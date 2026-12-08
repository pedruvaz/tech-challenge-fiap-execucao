import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { Injectable } from '@nestjs/common';
import { ExecucaoStatus, type FilaExecucao } from './execucao.types';

// Padrões de acesso DynamoDB:
//   Por OS:     PK=OS#{osId}            SK=EXECUCAO#{execucaoId}
//   Fila:       GSI1PK=STATUS#{status}  GSI1SK=createdAt (ordenado por chegada)
export abstract class FilaExecucaoRepository {
  abstract enfileirar(item: FilaExecucao): Promise<void>;
  abstract atualizarStatus(
    osId: string,
    execucaoId: string,
    status: ExecucaoStatus,
  ): Promise<void>;
  abstract listarPorStatus(status?: ExecucaoStatus): Promise<FilaExecucao[]>;
}

// ─── DynamoDB ────────────────────────────────────────────────────────────────

type FilaItem = FilaExecucao & {
  PK: string;
  SK: string;
  GSI1PK: string;
  GSI1SK: string;
};

function toItem(f: FilaExecucao): FilaItem {
  return {
    ...f,
    PK: `OS#${f.osId}`,
    SK: `EXECUCAO#${f.execucaoId}`,
    GSI1PK: `STATUS#${f.status}`,
    GSI1SK: f.createdAt,
  };
}

function fromItem(item: Record<string, unknown>): FilaExecucao {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g2, ...rest } = item;
  return rest as FilaExecucao;
}

/* istanbul ignore next */
@Injectable()
export class DynamodbFilaExecucaoRepository extends FilaExecucaoRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {
    super();
  }

  async enfileirar(item: FilaExecucao): Promise<void> {
    await this.client.send(
      new PutCommand({ TableName: this.tableName, Item: toItem(item) }),
    );
  }

  async atualizarStatus(
    osId: string,
    execucaoId: string,
    status: ExecucaoStatus,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `OS#${osId}`, SK: `EXECUCAO#${execucaoId}` },
        UpdateExpression: 'SET #st = :st, GSI1PK = :gsi1pk, updatedAt = :now',
        ExpressionAttributeNames: { '#st': 'status' },
        ExpressionAttributeValues: {
          ':st': status,
          ':gsi1pk': `STATUS#${status}`,
          ':now': now,
        },
      }),
    );
  }

  async listarPorStatus(status?: ExecucaoStatus): Promise<FilaExecucao[]> {
    if (status) {
      const result = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: 'GSI1',
          KeyConditionExpression: 'GSI1PK = :gsi1pk',
          ExpressionAttributeValues: { ':gsi1pk': `STATUS#${status}` },
        }),
      );
      return (result.Items ?? []).map((i) =>
        fromItem(i as Record<string, unknown>),
      );
    }

    // Sem filtro: varre todos os status (scan simplificado para demonstração)
    const results = await Promise.all(
      Object.values(ExecucaoStatus).map((s) =>
        this.client.send(
          new QueryCommand({
            TableName: this.tableName,
            IndexName: 'GSI1',
            KeyConditionExpression: 'GSI1PK = :gsi1pk',
            ExpressionAttributeValues: { ':gsi1pk': `STATUS#${s}` },
          }),
        ),
      ),
    );
    return results
      .flatMap((r) => r.Items ?? [])
      .map((i) => fromItem(i as Record<string, unknown>));
  }
}

// ─── Fake (testes sem DynamoDB Local) ────────────────────────────────────────

@Injectable()
export class InMemoryFilaExecucaoRepository extends FilaExecucaoRepository {
  private readonly store = new Map<string, FilaExecucao>();

  enfileirar(item: FilaExecucao): Promise<void> {
    this.store.set(`${item.osId}#${item.execucaoId}`, { ...item });
    return Promise.resolve();
  }

  atualizarStatus(
    osId: string,
    execucaoId: string,
    status: ExecucaoStatus,
  ): Promise<void> {
    const key = `${osId}#${execucaoId}`;
    const item = this.store.get(key);
    if (item) {
      this.store.set(key, {
        ...item,
        status,
        updatedAt: new Date().toISOString(),
      });
    }
    return Promise.resolve();
  }

  listarPorStatus(status?: ExecucaoStatus): Promise<FilaExecucao[]> {
    const all = [...this.store.values()];
    return Promise.resolve(
      status ? all.filter((i) => i.status === status) : all,
    );
  }
}
