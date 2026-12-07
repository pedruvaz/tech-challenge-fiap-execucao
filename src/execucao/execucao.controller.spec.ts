import { ExecucaoController } from './execucao.controller';
import { ExecucaoStatus, type FilaExecucao } from './execucao.types';
import { InMemoryFilaExecucaoRepository } from './fila-execucao.repository';

function makeItem(osId: string, status: ExecucaoStatus): FilaExecucao {
  return {
    osId,
    execucaoId: `exec-${osId}`,
    mecanicoId: 'mec-1',
    pecas: [],
    status,
    sagaId: 's',
    correlationId: 'c',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe('ExecucaoController', () => {
  it('lista todos os itens da fila sem filtro', async () => {
    const repo = new InMemoryFilaExecucaoRepository();
    await repo.enfileirar(makeItem('os-1', ExecucaoStatus.AGUARDANDO));
    await repo.enfileirar(makeItem('os-2', ExecucaoStatus.CONCLUIDA));
    const controller = new ExecucaoController(repo);

    const result = await controller.listarFila(undefined);
    expect(result).toHaveLength(2);
  });

  it('filtra por status quando informado', async () => {
    const repo = new InMemoryFilaExecucaoRepository();
    await repo.enfileirar(makeItem('os-1', ExecucaoStatus.AGUARDANDO));
    await repo.enfileirar(makeItem('os-2', ExecucaoStatus.CONCLUIDA));
    const controller = new ExecucaoController(repo);

    const result = await controller.listarFila(ExecucaoStatus.AGUARDANDO);
    expect(result).toHaveLength(1);
    expect(result[0].osId).toBe('os-1');
  });

  it('retorna lista vazia quando não há itens', async () => {
    const controller = new ExecucaoController(
      new InMemoryFilaExecucaoRepository(),
    );
    const result = await controller.listarFila();
    expect(result).toHaveLength(0);
  });
});
