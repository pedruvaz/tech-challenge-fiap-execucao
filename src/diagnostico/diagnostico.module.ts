import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { Module, type Provider } from '@nestjs/common';
import { MessageDispatcher } from '../messaging/message-dispatcher';
import { DiagnosticarHandler } from './diagnosticar.handler';
import {
  DiagnosticoRepository,
  DynamodbDiagnosticoRepository,
  InMemoryDiagnosticoRepository,
} from './diagnostico.repository';

// Módulo NestJS que monta as dependências. Lê a env DYNAMODB_DRIVER:

// dynamodb → instancia o DynamoDBDocumentClient real (com suporte a DYNAMODB_ENDPOINT para DynamoDB Local) e injeta o DynamodbDiagnosticoRepository
// qualquer outro valor (padrão: memory) → injeta o InMemoryDiagnosticoRepository

// Registra o DiagnosticarHandler via MessagingModule.forFeature([DiagnosticarHandler]) — isso o adiciona ao dispatcher global do template.

function buildRepository(): Provider {
  const driver = process.env.DYNAMODB_DRIVER ?? 'memory';

  if (driver === 'dynamodb') {
    return {
      provide: DiagnosticoRepository,
      useFactory: () => {
        const client = DynamoDBDocumentClient.from(
          new DynamoDBClient({
            region: process.env.AWS_REGION ?? 'us-east-1',
            ...(process.env.DYNAMODB_ENDPOINT
              ? { endpoint: process.env.DYNAMODB_ENDPOINT }
              : {}),
          }),
        );
        const tableName =
          process.env.DYNAMODB_TABLE_DIAGNOSTICOS ?? 'execucao-diagnosticos';
        return new DynamodbDiagnosticoRepository(client, tableName);
      },
    };
  }

  return {
    provide: DiagnosticoRepository,
    useClass: InMemoryDiagnosticoRepository,
  };
}

@Module({
  providers: [
    buildRepository(),
    DiagnosticarHandler,
    {
      provide: 'MESSAGE_HANDLERS_REGISTRATION_DiagnosticarHandler',
      useFactory: (
        dispatcher: MessageDispatcher,
        handler: DiagnosticarHandler,
      ) => {
        dispatcher.register(handler);
        return true;
      },
      inject: [MessageDispatcher, DiagnosticarHandler],
    },
  ],
})
export class DiagnosticoModule {}
