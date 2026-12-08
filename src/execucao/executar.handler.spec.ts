import { createEnvelope } from '../messaging/message-envelope';
import { InMemoryOutboxStore } from '../messaging/outbox/outbox.store';
import { InMemoryEstoqueRepository } from './estoque.repository';
import { ExecutarHandler } from './executar.handler';
import { ExecucaoStatus } from './execucao.types';
import { InMemoryFilaExecucaoRepository } from './fila-execucao.repository';

function makeHandler() {
  const estoque = new InMemoryEstoqueRepository();
  const fila = new InMemoryFilaExecucaoRepository();
  const outbox = new InMemoryOutboxStore();
  const handler = new ExecutarHandler(estoque, fila, outbox);
  return { estoque, fila, outbox, handler };
}

function makeEnvelope(
  osId: string,
  pecas: { pecaId: string; quantidade: number }[],
) {
  return createEnvelope(
    'execucao.executar',
    { osId, mecanicoId: 'mec-1', pecas },
    { sagaId: 'saga-1', correlationId: 'corr-1' },
  );
}

describe('ExecutarHandler — reserva com estoque', () => {
  it('envia execucao.finalizada quando todas as peças estão disponíveis', async () => {
    const { estoque, outbox, handler } = makeHandler();
    await estoque.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
    ]);

    await handler.handle(
      makeEnvelope('os-1', [{ pecaId: 'p1', quantidade: 2 }]),
    );

    const [rec] = await outbox.pullPending(10);
    expect(rec.envelope.type).toBe('execucao.finalizada');
    expect((rec.envelope.payload as { osId: string }).osId).toBe('os-1');
  });

  it('a OS fica com status CONCLUIDA na fila após execução', async () => {
    const { estoque, fila, handler } = makeHandler();
    await estoque.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
    ]);

    await handler.handle(
      makeEnvelope('os-1', [{ pecaId: 'p1', quantidade: 1 }]),
    );

    const [item] = await fila.listarPorStatus(ExecucaoStatus.CONCLUIDA);
    expect(item).toBeDefined();
    expect(item.osId).toBe('os-1');
  });

  it('desconta a quantidade reservada do estoque', async () => {
    const { estoque, handler } = makeHandler();
    await estoque.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 10 },
    ]);

    await handler.handle(
      makeEnvelope('os-1', [{ pecaId: 'p1', quantidade: 4 }]),
    );

    const item = await estoque.buscar('p1');
    expect(item?.quantidadeDisponivel).toBe(6);
  });

  it('propaga sagaId e correlationId na resposta', async () => {
    const { estoque, outbox, handler } = makeHandler();
    await estoque.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
    ]);

    await handler.handle(
      makeEnvelope('os-1', [{ pecaId: 'p1', quantidade: 1 }]),
    );

    const [rec] = await outbox.pullPending(10);
    expect(rec.envelope.sagaId).toBe('saga-1');
    expect(rec.envelope.correlationId).toBe('corr-1');
  });
});

describe('ExecutarHandler — falta de peça', () => {
  it('envia execucao.falhaPecas quando não há estoque', async () => {
    const { estoque, outbox, handler } = makeHandler();
    await estoque.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 1 },
    ]);

    await handler.handle(
      makeEnvelope('os-1', [{ pecaId: 'p1', quantidade: 5 }]),
    );

    const [rec] = await outbox.pullPending(10);
    expect(rec.envelope.type).toBe('execucao.falhaPecas');
    expect(
      (rec.envelope.payload as { pecasFaltantes: string[] }).pecasFaltantes,
    ).toContain('p1');
  });

  it('reverte peças já reservadas quando uma falha', async () => {
    const { estoque, outbox, handler } = makeHandler();
    await estoque.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
      { pecaId: 'p2', descricao: 'Óleo', quantidadeDisponivel: 0 },
    ]);

    await handler.handle(
      makeEnvelope('os-1', [
        { pecaId: 'p1', quantidade: 2 },
        { pecaId: 'p2', quantidade: 1 },
      ]),
    );

    // p1 deve ter sido revertida
    const p1 = await estoque.buscar('p1');
    expect(p1?.quantidadeDisponivel).toBe(5);

    const [rec] = await outbox.pullPending(10);
    expect(rec.envelope.type).toBe('execucao.falhaPecas');
  });

  it('não enfileira a OS quando há falta de peça', async () => {
    const { estoque, fila, handler } = makeHandler();
    await estoque.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 0 },
    ]);

    await handler.handle(
      makeEnvelope('os-1', [{ pecaId: 'p1', quantidade: 1 }]),
    );

    const fila_aguardando = await fila.listarPorStatus();
    expect(fila_aguardando).toHaveLength(0);
  });
});
