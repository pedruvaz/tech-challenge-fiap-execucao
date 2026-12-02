import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  createEnvelope,
  type MessageEnvelope,
} from '../messaging/message-envelope';
import type { MessageHandler } from '../messaging/message-handler';
import { OutboxStore } from '../messaging/outbox/outbox.store';
import { DiagnosticoRepository } from './diagnostico.repository';
import {
  DiagnosticoStatus,
  type DiagnosticoConcluido,
  type DiagnosticarPayload,
} from './diagnostico.types';

export const DIAGNOSTICO_REPLY_DESTINATION = 'orchestrator.replies';

// O coração da feature. Implementa MessageHandler<DiagnosticarPayload> com type = 'execucao.diagnosticar' — isso faz o MessageDispatcher do template rotear mensagens com esse tipo para cá automaticamente.z

@Injectable()
export class DiagnosticarHandler implements MessageHandler<DiagnosticarPayload> {
  readonly type = 'execucao.diagnosticar';

  constructor(
    private readonly repository: DiagnosticoRepository,
    private readonly outbox: OutboxStore,
  ) {}

  async handle(envelope: MessageEnvelope<DiagnosticarPayload>): Promise<void> {
    const { osId, mecanicoId, servicos, pecas } = envelope.payload;
    const diagnosticoId = randomUUID();
    const now = new Date().toISOString();

    // 1. Registra o diagnóstico em andamento
    await this.repository.salvar({
      osId,
      diagnosticoId,
      status: DiagnosticoStatus.EM_DIAGNOSTICO,
      mecanicoId,
      servicos,
      pecas,
      sagaId: envelope.sagaId,
      correlationId: envelope.correlationId,
      createdAt: now,
      updatedAt: now,
    });

    // 2. Conclui o diagnóstico (nesta etapa os dados já foram fornecidos)
    await this.repository.atualizarStatus(
      osId,
      diagnosticoId,
      DiagnosticoStatus.DIAGNOSTICO_CONCLUIDO,
    );

    // 3. Responde ao orquestrador com a lista de serviços e peças
    const reply = createEnvelope<DiagnosticoConcluido>(
      'diagnostico.concluido',
      {
        osId,
        diagnosticoId,
        status: DiagnosticoStatus.DIAGNOSTICO_CONCLUIDO,
        servicos,
        pecas,
      },
      { sagaId: envelope.sagaId, correlationId: envelope.correlationId },
    );

    await this.outbox.add(DIAGNOSTICO_REPLY_DESTINATION, reply);
  }
}
