import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  createEnvelope,
  type MessageEnvelope,
} from '../messaging/message-envelope';
import type { MessageHandler } from '../messaging/message-handler';
import { OutboxStore } from '../messaging/outbox/outbox.store';
import {
  EstoqueInsuficienteError,
  EstoqueRepository,
} from './estoque.repository';
import { FilaExecucaoRepository } from './fila-execucao.repository';
import {
  ExecucaoStatus,
  type ExecucaoFalhaPecas,
  type ExecucaoFinalizada,
  type ExecutarPayload,
  type ItemReserva,
} from './execucao.types';

export const EXECUCAO_REPLY_DESTINATION = 'orchestrator.replies';

@Injectable()
export class ExecutarHandler implements MessageHandler<ExecutarPayload> {
  readonly type = 'execucao.executar';

  constructor(
    private readonly estoque: EstoqueRepository,
    private readonly fila: FilaExecucaoRepository,
    private readonly outbox: OutboxStore,
  ) {}

  async handle(envelope: MessageEnvelope<ExecutarPayload>): Promise<void> {
    const { osId, mecanicoId, pecas } = envelope.payload;
    const opts = {
      sagaId: envelope.sagaId,
      correlationId: envelope.correlationId,
    };

    // 1. Tenta reservar cada peça; ConditionExpression garante atomicidade por item
    const reservadas: ItemReserva[] = [];
    const faltantes: string[] = [];

    for (const peca of pecas) {
      try {
        await this.estoque.reservar(osId, peca.pecaId, peca.quantidade);
        reservadas.push(peca);
      } catch (err) {
        if (err instanceof EstoqueInsuficienteError) {
          faltantes.push(peca.pecaId);
        } else {
          throw err;
        }
      }
    }

    // 2. Falta de peça → reverte reservas já feitas e notifica falha
    if (faltantes.length > 0) {
      for (const r of reservadas) {
        await this.estoque.liberar(osId, r.pecaId, r.quantidade);
      }
      await this.outbox.add(
        EXECUCAO_REPLY_DESTINATION,
        createEnvelope<ExecucaoFalhaPecas>(
          'execucao.falhaPecas',
          { osId, pecasFaltantes: faltantes },
          opts,
        ),
      );
      return;
    }

    // 3. Todas as peças reservadas → enfileira e executa
    const execucaoId = randomUUID();
    const now = new Date().toISOString();

    await this.fila.enfileirar({
      osId,
      execucaoId,
      mecanicoId,
      pecas,
      status: ExecucaoStatus.AGUARDANDO,
      sagaId: envelope.sagaId,
      correlationId: envelope.correlationId,
      createdAt: now,
      updatedAt: now,
    });

    await this.fila.atualizarStatus(
      osId,
      execucaoId,
      ExecucaoStatus.EM_EXECUCAO,
    );
    await this.fila.atualizarStatus(osId, execucaoId, ExecucaoStatus.CONCLUIDA);

    // 4. Notifica orquestrador — OS Service marca a OS como finalizada
    await this.outbox.add(
      EXECUCAO_REPLY_DESTINATION,
      createEnvelope<ExecucaoFinalizada>(
        'execucao.finalizada',
        { osId, execucaoId },
        opts,
      ),
    );
  }
}
