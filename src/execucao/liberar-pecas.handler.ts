import { Injectable } from '@nestjs/common';
import {
  createEnvelope,
  type MessageEnvelope,
} from '../messaging/message-envelope';
import type { MessageHandler } from '../messaging/message-handler';
import { OutboxStore } from '../messaging/outbox/outbox.store';
import { EstoqueRepository } from './estoque.repository';
import { LiberarPecasPayload, PecasLiberadas } from './execucao.types';

const REPLY_DESTINATION = 'orchestrator.replies';

@Injectable()
export class LiberarPecasHandler implements MessageHandler<LiberarPecasPayload> {
  readonly type = 'execucao.liberarPecas';

  constructor(
    private readonly estoque: EstoqueRepository,
    private readonly outbox: OutboxStore,
  ) {}

  async handle(envelope: MessageEnvelope<LiberarPecasPayload>): Promise<void> {
    const { osId, pecas } = envelope.payload;
    const opts = {
      sagaId: envelope.sagaId,
      correlationId: envelope.correlationId,
    };

    for (const peca of pecas) {
      await this.estoque.liberar(osId, peca.pecaId, peca.quantidade);
    }

    await this.outbox.add(
      REPLY_DESTINATION,
      createEnvelope<PecasLiberadas>('execucao.pecasLiberadas', { osId }, opts),
    );
  }
}
