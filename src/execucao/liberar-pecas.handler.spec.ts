import { createEnvelope } from '../messaging/message-envelope';
import { InMemoryOutboxStore } from '../messaging/outbox/outbox.store';
import { InMemoryEstoqueRepository } from './estoque.repository';
import { LiberarPecasHandler } from './liberar-pecas.handler';

function makeHandler() {
  const estoque = new InMemoryEstoqueRepository();
  const outbox = new InMemoryOutboxStore();
  const handler = new LiberarPecasHandler(estoque, outbox);
  return { estoque, outbox, handler };
}

describe('LiberarPecasHandler', () => {
  it('devolve as peças ao estoque e envia execucao.pecasLiberadas', async () => {
    const { estoque, outbox, handler } = makeHandler();
    await estoque.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
    ]);
    await estoque.reservar('os-1', 'p1', 3);

    await handler.handle(
      createEnvelope(
        'execucao.liberarPecas',
        { osId: 'os-1', pecas: [{ pecaId: 'p1', quantidade: 3 }] },
        { sagaId: 's', correlationId: 'c' },
      ),
    );

    const item = await estoque.buscar('p1');
    expect(item?.quantidadeDisponivel).toBe(5);

    const [rec] = await outbox.pullPending(10);
    expect(rec.envelope.type).toBe('execucao.pecasLiberadas');
  });

  it('liberação repetida é idempotente — estoque não fica incorreto', async () => {
    const { estoque, handler } = makeHandler();
    await estoque.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
    ]);
    await estoque.reservar('os-1', 'p1', 3);

    const envelope = createEnvelope(
      'execucao.liberarPecas',
      { osId: 'os-1', pecas: [{ pecaId: 'p1', quantidade: 3 }] },
      { sagaId: 's', correlationId: 'c' },
    );

    await handler.handle(envelope);
    await handler.handle(envelope); // segunda chamada

    const item = await estoque.buscar('p1');
    expect(item?.quantidadeDisponivel).toBe(5); // voltou ao original, não a 8
  });

  it('propaga sagaId e correlationId na resposta', async () => {
    const { estoque, outbox, handler } = makeHandler();
    await estoque.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
    ]);
    await estoque.reservar('os-X', 'p1', 1);

    await handler.handle(
      createEnvelope(
        'execucao.liberarPecas',
        { osId: 'os-X', pecas: [{ pecaId: 'p1', quantidade: 1 }] },
        { sagaId: 'saga-99', correlationId: 'corr-99' },
      ),
    );

    const [rec] = await outbox.pullPending(10);
    expect(rec.envelope.sagaId).toBe('saga-99');
    expect(rec.envelope.correlationId).toBe('corr-99');
  });

  it('type do handler é execucao.liberarPecas', () => {
    const { handler } = makeHandler();
    expect(handler.type).toBe('execucao.liberarPecas');
  });
});
