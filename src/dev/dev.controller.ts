import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBody, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { EstoqueRepository, PecaEstoque } from '../execucao/estoque.repository';
import { createEnvelope } from '../messaging/message-envelope';
import { MessagePublisher } from '../messaging/message-publisher';
import { MessagingConfig } from '../messaging/messaging.config';

@ApiTags('dev')
@Controller('dev')
export class DevController {
  constructor(
    private readonly publisher: MessagePublisher,
    private readonly config: MessagingConfig,
    private readonly estoque: EstoqueRepository,
  ) {}

  @Post('estoque')
  @HttpCode(204)
  @ApiBody({
    schema: {
      example: [{ pecaId: 'peca-001', descricao: 'Filtro de óleo', quantidadeDisponivel: 10 }],
      type: 'array',
      items: {
        properties: {
          pecaId: { type: 'string' },
          descricao: { type: 'string' },
          quantidadeDisponivel: { type: 'number' },
        },
        required: ['pecaId', 'descricao', 'quantidadeDisponivel'],
      },
    },
  })
  async inicializarEstoque(@Body() pecas: PecaEstoque[]): Promise<void> {
    return this.estoque.inicializar(pecas);
  }

  @Post('mensagem')
  @ApiBody({
    schema: {
      example: {
        type: 'execucao.executar',
        payload: {
          osId: 'os-001',
          mecanicoId: 'mec-001',
          pecas: [{ pecaId: 'peca-001', quantidade: 2 }],
        },
      },
      properties: {
        type: {
          type: 'string',
          description:
            'Tipo da mensagem: execucao.executar | execucao.liberarPecas | diagnostico.diagnosticar',
        },
        payload: { type: 'object' },
      },
      required: ['type', 'payload'],
    },
  })
  async enviar(@Body() body: { type: string; payload: unknown }): Promise<{ messageId: string }> {
    const envelope = createEnvelope(body.type, body.payload, {
      sagaId: randomUUID(),
      correlationId: randomUUID(),
    });
    const destination = this.config.resolveDestination(this.config.inboundQueue);
    await this.publisher.publish(destination, envelope);
    return { messageId: envelope.messageId };
  }
}
