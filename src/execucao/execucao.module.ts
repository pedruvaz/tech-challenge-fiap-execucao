import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { Module, type Provider } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module';
import {
  EstoqueRepository,
  DynamodbEstoqueRepository,
  InMemoryEstoqueRepository,
} from './estoque.repository';
import {
  FilaExecucaoRepository,
  DynamodbFilaExecucaoRepository,
  InMemoryFilaExecucaoRepository,
} from './fila-execucao.repository';
import { ExecutarHandler } from './executar.handler';
import { LiberarPecasHandler } from './liberar-pecas.handler';
import { ExecucaoController } from './execucao.controller';

function buildDynamoClient(): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(
    new DynamoDBClient({
      region: process.env.AWS_REGION ?? 'us-east-1',
      ...(process.env.DYNAMODB_ENDPOINT
        ? { endpoint: process.env.DYNAMODB_ENDPOINT }
        : {}),
    }),
  );
}

function buildProviders(): Provider[] {
  const driver = process.env.DYNAMODB_DRIVER ?? 'memory';

  if (driver === 'dynamodb') {
    const client = buildDynamoClient();
    const estoqueTable =
      process.env.DYNAMODB_TABLE_ESTOQUE ?? 'execucao-estoque';
    const filaTable = process.env.DYNAMODB_TABLE_FILA ?? 'execucao-fila';
    return [
      {
        provide: EstoqueRepository,
        useValue: new DynamodbEstoqueRepository(client, estoqueTable),
      },
      {
        provide: FilaExecucaoRepository,
        useValue: new DynamodbFilaExecucaoRepository(client, filaTable),
      },
    ];
  }

  return [
    { provide: EstoqueRepository, useClass: InMemoryEstoqueRepository },
    {
      provide: FilaExecucaoRepository,
      useClass: InMemoryFilaExecucaoRepository,
    },
  ];
}

@Module({
  imports: [MessagingModule.forFeature([ExecutarHandler, LiberarPecasHandler])],
  providers: buildProviders(),
  controllers: [ExecucaoController],
})
export class ExecucaoModule {}
