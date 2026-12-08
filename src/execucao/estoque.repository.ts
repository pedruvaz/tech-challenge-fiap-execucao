import {
  DynamoDBDocumentClient,
  PutCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { Injectable } from '@nestjs/common';

export class EstoqueInsuficienteError extends Error {
  constructor(public readonly pecaId: string) {
    super(`Estoque insuficiente para peça ${pecaId}`);
    this.name = 'EstoqueInsuficienteError';
  }
}

export type PecaEstoque = {
  pecaId: string;
  descricao: string;
  quantidadeDisponivel: number;
};

// Acesso DynamoDB:
//   Estoque:  PK=PECA#{pecaId}       SK=ESTOQUE
//   Reserva:  PK=RESERVA#{osId}      SK=PECA#{pecaId}
//
// Reserva usa TransactWrite com ConditionExpression (quantidadeDisponivel >= :qtd)
// — garante atomicidade sem condição de corrida.
// Liberação é idempotente: só executa se a reserva ainda estiver ATIVA.
export abstract class EstoqueRepository {
  abstract inicializar(pecas: PecaEstoque[]): Promise<void>;
  abstract reservar(
    osId: string,
    pecaId: string,
    quantidade: number,
  ): Promise<void>;
  abstract liberar(
    osId: string,
    pecaId: string,
    quantidade: number,
  ): Promise<void>;
  abstract buscar(pecaId: string): Promise<PecaEstoque | undefined>;
}

// ─── DynamoDB ────────────────────────────────────────────────────────────────

/* istanbul ignore next */
@Injectable()
export class DynamodbEstoqueRepository extends EstoqueRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {
    super();
  }

  async inicializar(pecas: PecaEstoque[]): Promise<void> {
    await Promise.all(
      pecas.map((p) =>
        this.client.send(
          new PutCommand({
            TableName: this.tableName,
            Item: {
              PK: `PECA#${p.pecaId}`,
              SK: 'ESTOQUE',
              ...p,
            },
          }),
        ),
      ),
    );
  }

  async reservar(
    osId: string,
    pecaId: string,
    quantidade: number,
  ): Promise<void> {
    try {
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `PECA#${pecaId}`, SK: 'ESTOQUE' },
                UpdateExpression:
                  'SET quantidadeDisponivel = quantidadeDisponivel - :qtd',
                ConditionExpression: 'quantidadeDisponivel >= :qtd',
                ExpressionAttributeValues: { ':qtd': quantidade },
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  PK: `RESERVA#${osId}`,
                  SK: `PECA#${pecaId}`,
                  osId,
                  pecaId,
                  quantidade,
                  status: 'ATIVA',
                },
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
          ],
        }),
      );
    } catch (err: unknown) {
      const name = (err as { name?: string }).name ?? '';
      if (
        name === 'TransactionCanceledException' ||
        name === 'ConditionalCheckFailedException'
      ) {
        throw new EstoqueInsuficienteError(pecaId);
      }
      throw err;
    }
  }

  async liberar(
    osId: string,
    pecaId: string,
    quantidade: number,
  ): Promise<void> {
    try {
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `PECA#${pecaId}`, SK: 'ESTOQUE' },
                UpdateExpression:
                  'SET quantidadeDisponivel = quantidadeDisponivel + :qtd',
                ExpressionAttributeValues: { ':qtd': quantidade },
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: `RESERVA#${osId}`, SK: `PECA#${pecaId}` },
                UpdateExpression: 'SET #st = :liberada',
                ConditionExpression: '#st = :ativa',
                ExpressionAttributeNames: { '#st': 'status' },
                ExpressionAttributeValues: {
                  ':liberada': 'LIBERADA',
                  ':ativa': 'ATIVA',
                },
              },
            },
          ],
        }),
      );
    } catch (err: unknown) {
      // Reserva já estava LIBERADA → idempotente, não é erro
      const name = (err as { name?: string }).name ?? '';
      if (
        name === 'TransactionCanceledException' ||
        name === 'ConditionalCheckFailedException'
      ) {
        return;
      }
      throw err;
    }
  }

  async buscar(pecaId: string): Promise<PecaEstoque | undefined> {
    const { GetCommand } = await import('@aws-sdk/lib-dynamodb');
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `PECA#${pecaId}`, SK: 'ESTOQUE' },
      }),
    );
    if (!result.Item) return undefined;

    /* eslint-disable @typescript-eslint/no-unused-vars */
    const {
      PK: _pk,
      SK: _sk,
      ...rest
    } = result.Item as Record<string, unknown>;
    /* eslint-enable @typescript-eslint/no-unused-vars */
    return rest as PecaEstoque;
  }
}

// ─── Fake (testes sem DynamoDB Local) ────────────────────────────────────────

type ReservaRecord = { quantidade: number; status: 'ATIVA' | 'LIBERADA' };

@Injectable()
export class InMemoryEstoqueRepository extends EstoqueRepository {
  private readonly estoque = new Map<string, PecaEstoque>();
  private readonly reservas = new Map<string, ReservaRecord>();

  private reservaKey(osId: string, pecaId: string) {
    return `${osId}#${pecaId}`;
  }

  inicializar(pecas: PecaEstoque[]): Promise<void> {
    pecas.forEach((p) => this.estoque.set(p.pecaId, { ...p }));
    return Promise.resolve();
  }

  reservar(osId: string, pecaId: string, quantidade: number): Promise<void> {
    const item = this.estoque.get(pecaId);
    if (!item || item.quantidadeDisponivel < quantidade) {
      return Promise.reject(new EstoqueInsuficienteError(pecaId));
    }
    item.quantidadeDisponivel -= quantidade;
    this.reservas.set(this.reservaKey(osId, pecaId), {
      quantidade,
      status: 'ATIVA',
    });
    return Promise.resolve();
  }

  liberar(osId: string, pecaId: string, quantidade: number): Promise<void> {
    const key = this.reservaKey(osId, pecaId);
    const reserva = this.reservas.get(key);
    if (!reserva || reserva.status === 'LIBERADA') return Promise.resolve(); // idempotente
    const item = this.estoque.get(pecaId);
    if (item) item.quantidadeDisponivel += quantidade;
    reserva.status = 'LIBERADA';
    return Promise.resolve();
  }

  buscar(pecaId: string): Promise<PecaEstoque | undefined> {
    const item = this.estoque.get(pecaId);
    return Promise.resolve(item ? { ...item } : undefined);
  }
}
