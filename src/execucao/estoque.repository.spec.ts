import {
  EstoqueInsuficienteError,
  InMemoryEstoqueRepository,
} from './estoque.repository';

function makeRepo() {
  const repo = new InMemoryEstoqueRepository();
  return repo;
}

describe('InMemoryEstoqueRepository', () => {
  it('reserva com estoque disponível diminui a quantidade', async () => {
    const repo = makeRepo();
    await repo.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
    ]);

    await repo.reservar('os-1', 'p1', 2);

    const item = await repo.buscar('p1');
    expect(item?.quantidadeDisponivel).toBe(3);
  });

  it('falta de peça lança EstoqueInsuficienteError', async () => {
    const repo = makeRepo();
    await repo.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 1 },
    ]);

    await expect(repo.reservar('os-1', 'p1', 5)).rejects.toBeInstanceOf(
      EstoqueInsuficienteError,
    );
  });

  it('falta de peça não altera a quantidade disponível', async () => {
    const repo = makeRepo();
    await repo.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 2 },
    ]);

    await expect(repo.reservar('os-1', 'p1', 10)).rejects.toBeInstanceOf(
      EstoqueInsuficienteError,
    );

    const item = await repo.buscar('p1');
    expect(item?.quantidadeDisponivel).toBe(2);
  });

  it('liberar devolve a quantidade ao estoque', async () => {
    const repo = makeRepo();
    await repo.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
    ]);
    await repo.reservar('os-1', 'p1', 3);

    await repo.liberar('os-1', 'p1', 3);

    const item = await repo.buscar('p1');
    expect(item?.quantidadeDisponivel).toBe(5);
  });

  it('liberação repetida é idempotente — não adiciona quantidade duas vezes', async () => {
    const repo = makeRepo();
    await repo.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
    ]);
    await repo.reservar('os-1', 'p1', 3);

    await repo.liberar('os-1', 'p1', 3);
    await repo.liberar('os-1', 'p1', 3); // segunda chamada não deve adicionar novamente

    const item = await repo.buscar('p1');
    expect(item?.quantidadeDisponivel).toBe(5); // voltou ao original, não a 8
  });

  it('liberar para reserva inexistente não lança erro', async () => {
    const repo = makeRepo();
    await repo.inicializar([
      { pecaId: 'p1', descricao: 'Filtro', quantidadeDisponivel: 5 },
    ]);

    await expect(
      repo.liberar('os-inexistente', 'p1', 2),
    ).resolves.not.toThrow();
  });
});
