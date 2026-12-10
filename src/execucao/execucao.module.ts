import { Module } from '@nestjs/common';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { MessageDispatcher } from '../messaging/message-dispatcher';
import {
  DynamodbEstoqueRepository,
  EstoqueRepository,
  InMemoryEstoqueRepository,
} from './estoque.repository';
import {
  DynamodbFilaExecucaoRepository,
  FilaExecucaoRepository,
  InMemoryFilaExecucaoRepository,
} from './fila-execucao.repository';
import { ExecutarHandler } from './executar.handler';
import { LiberarPecasHandler } from './liberar-pecas.handler';
import { ExecucaoController } from './execucao.controller';

function makeDynamoClient() {
  const raw = new DynamoDBClient({
    region: process.env.AWS_REGION ?? 'us-east-1',
    ...(process.env.DYNAMODB_ENDPOINT
      ? { endpoint: process.env.DYNAMODB_ENDPOINT }
      : {}),
  });
  return DynamoDBDocumentClient.from(raw);
}

@Module({
  controllers: [ExecucaoController],
  providers: [
    {
      provide: EstoqueRepository,
      useFactory: (): EstoqueRepository => {
        if (process.env.DYNAMODB_DRIVER === 'dynamodb') {
          return new DynamodbEstoqueRepository(
            makeDynamoClient(),
            process.env.DYNAMODB_TABLE_ESTOQUE ?? 'execucao-estoque',
          );
        }
        return new InMemoryEstoqueRepository();
      },
    },
    {
      provide: FilaExecucaoRepository,
      useFactory: (): FilaExecucaoRepository => {
        if (process.env.DYNAMODB_DRIVER === 'dynamodb') {
          return new DynamodbFilaExecucaoRepository(
            makeDynamoClient(),
            process.env.DYNAMODB_TABLE_FILA ?? 'execucao-fila',
          );
        }
        return new InMemoryFilaExecucaoRepository();
      },
    },
    ExecutarHandler,
    LiberarPecasHandler,
    {
      provide:
        'MESSAGE_HANDLERS_REGISTRATION_ExecutarHandler_LiberarPecasHandler',
      useFactory: (
        dispatcher: MessageDispatcher,
        executar: ExecutarHandler,
        liberarPecas: LiberarPecasHandler,
      ) => {
        dispatcher.register(executar);
        dispatcher.register(liberarPecas);
        return true;
      },
      inject: [MessageDispatcher, ExecutarHandler, LiberarPecasHandler],
    },
  ],
  exports: [EstoqueRepository],
})
export class ExecucaoModule {}
