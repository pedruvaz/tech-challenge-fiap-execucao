import { Injectable } from '@nestjs/common';
import {
  createEnvelope,
  type MessageEnvelope,
} from '../messaging/message-envelope';
import type { MessageHandler } from '../messaging/message-handler';
import { OutboxStore } from '../messaging/outbox/outbox.store';
import { EstoqueRepository } from './estoque.repository';
import {
  type LiberarPecasPayload,
  type PecasLiberadas,
} from './execucao.types';
import { EXECUCAO_REPLY_DESTINATION } from './executar.handler';

// Compensação do Saga: libera as peças reservadas para uma OS.
// Idempotente: pode ser chamado múltiplas vezes para o mesmo osId/pecaId
// sem efeito colateral (a reserva só é revertida uma vez).
@Injectable()
export class LiberarPecasHandler implements MessageHandler<LiberarPecasPayload> {
  readonly type = 'execucao.liberarPecas';

  constructor(
    private readonly estoque: EstoqueRepository,
    private readonly outbox: OutboxStore,
  ) {}

  async handle(envelope: MessageEnvelope<LiberarPecasPayload>): Promise<void> {
    const { osId, pecas } = envelope.payload;

    for (const peca of pecas) {
      await this.estoque.liberar(osId, peca.pecaId, peca.quantidade);
    }

    await this.outbox.add(
      EXECUCAO_REPLY_DESTINATION,
      createEnvelope<PecasLiberadas>(
        'execucao.pecasLiberadas',
        { osId },
        { sagaId: envelope.sagaId, correlationId: envelope.correlationId },
      ),
    );
  }
}
