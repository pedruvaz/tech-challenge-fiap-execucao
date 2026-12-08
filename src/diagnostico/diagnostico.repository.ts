import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { Injectable } from '@nestjs/common';
import type { Diagnostico, DiagnosticoStatus } from './diagnostico.types';

// Padrões de acesso modelados no DynamoDB:
//   1. Por OS:     PK = "OS#{osId}"              → SK begins_with "DIAGNOSTICO#"
//   2. Fila/status: GSI1PK = "STATUS#{status}"   → GSI1SK = createdAt (ordenado)

// Define o contrato: salvar, atualizarStatus, buscarPorOs. Nenhuma implementação, só a interface. O handler depende dessa abstração, não de DynamoDB.
export abstract class DiagnosticoRepository {
  abstract salvar(diagnostico: Diagnostico): Promise<void>;
  abstract atualizarStatus(
    osId: string,
    diagnosticoId: string,
    status: DiagnosticoStatus,
  ): Promise<void>;
  abstract buscarPorOs(osId: string): Promise<Diagnostico[]>;
}

// ─── DynamoDB ───────────────────────────────────────────────────────────────

type DiagnosticoItem = {
  PK: string;
  SK: string;
  GSI1PK: string;
  GSI1SK: string;
} & Omit<Diagnostico, 'osId' | 'diagnosticoId'> &
  Pick<Diagnostico, 'osId' | 'diagnosticoId'>;

function toPK(osId: string) {
  return `OS#${osId}`;
}
function toSK(diagnosticoId: string) {
  return `DIAGNOSTICO#${diagnosticoId}`;
}
function toGSI1PK(status: string) {
  return `STATUS#${status}`;
}

function toItem(d: Diagnostico): DiagnosticoItem {
  return {
    PK: toPK(d.osId),
    SK: toSK(d.diagnosticoId),
    GSI1PK: toGSI1PK(d.status),
    GSI1SK: d.createdAt,
    ...d,
  };
}

function fromItem(item: Record<string, unknown>): Diagnostico {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { PK: _pk, SK: _sk, GSI1PK: _g1pk, GSI1SK: _g1sk, ...rest } = item;
  return rest as Diagnostico;
}

/* istanbul ignore next */
@Injectable()
export class DynamodbDiagnosticoRepository extends DiagnosticoRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {
    super();
  }

  async salvar(diagnostico: Diagnostico): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: toItem(diagnostico),
      }),
    );
  }

  async atualizarStatus(
    osId: string,
    diagnosticoId: string,
    status: DiagnosticoStatus,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: toPK(osId), SK: toSK(diagnosticoId) },
        UpdateExpression:
          'SET #s = :s, GSI1PK = :gsi1pk, updatedAt = :updatedAt',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: {
          ':s': status,
          ':gsi1pk': toGSI1PK(status),
          ':updatedAt': now,
        },
      }),
    );
  }

  async buscarPorOs(osId: string): Promise<Diagnostico[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :skPrefix)',
        ExpressionAttributeValues: {
          ':pk': toPK(osId),
          ':skPrefix': 'DIAGNOSTICO#',
        },
      }),
    );
    return (result.Items ?? []).map((item) =>
      fromItem(item as Record<string, unknown>),
    );
  }
}

// ─── Fake (testes sem DynamoDB Local) ────────────────────────────────────────

@Injectable()
export class InMemoryDiagnosticoRepository extends DiagnosticoRepository {
  private readonly store = new Map<string, Diagnostico>();

  salvar(diagnostico: Diagnostico): Promise<void> {
    this.store.set(`${diagnostico.osId}#${diagnostico.diagnosticoId}`, {
      ...diagnostico,
    });
    return Promise.resolve();
  }

  atualizarStatus(
    osId: string,
    diagnosticoId: string,
    status: DiagnosticoStatus,
  ): Promise<void> {
    const key = `${osId}#${diagnosticoId}`;
    const existing = this.store.get(key);
    if (existing) {
      this.store.set(key, {
        ...existing,
        status,
        updatedAt: new Date().toISOString(),
      });
    }
    return Promise.resolve();
  }

  buscarPorOs(osId: string): Promise<Diagnostico[]> {
    return Promise.resolve(
      [...this.store.values()].filter((d) => d.osId === osId),
    );
  }
}
