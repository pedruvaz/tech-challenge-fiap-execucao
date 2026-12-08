import { InMemoryDiagnosticoRepository } from './diagnostico.repository';
import { DiagnosticoStatus, type Diagnostico } from './diagnostico.types';

function makeDiagnostico(overrides: Partial<Diagnostico> = {}): Diagnostico {
  return {
    osId: 'os-1',
    diagnosticoId: 'diag-1',
    status: DiagnosticoStatus.EM_DIAGNOSTICO,
    mecanicoId: 'mec-1',
    servicos: [{ id: 's1', descricao: 'Troca de óleo', precoEstimado: 150 }],
    pecas: [
      {
        id: 'p1',
        descricao: 'Filtro de óleo',
        quantidade: 1,
        precoUnitario: 40,
      },
    ],
    sagaId: 'saga-1',
    correlationId: 'corr-1',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('InMemoryDiagnosticoRepository', () => {
  it('salva e recupera diagnóstico por osId', async () => {
    const repo = new InMemoryDiagnosticoRepository();
    await repo.salvar(makeDiagnostico());

    const result = await repo.buscarPorOs('os-1');
    expect(result).toHaveLength(1);
    expect(result[0].diagnosticoId).toBe('diag-1');
  });

  it('atualiza o status do diagnóstico', async () => {
    const repo = new InMemoryDiagnosticoRepository();
    await repo.salvar(makeDiagnostico());

    await repo.atualizarStatus(
      'os-1',
      'diag-1',
      DiagnosticoStatus.DIAGNOSTICO_CONCLUIDO,
    );

    const [diag] = await repo.buscarPorOs('os-1');
    expect(diag.status).toBe(DiagnosticoStatus.DIAGNOSTICO_CONCLUIDO);
  });

  it('retorna lista vazia quando não há diagnóstico para a OS', async () => {
    const repo = new InMemoryDiagnosticoRepository();
    const result = await repo.buscarPorOs('os-inexistente');
    expect(result).toHaveLength(0);
  });

  it('busca por OS retorna apenas diagnósticos daquela OS', async () => {
    const repo = new InMemoryDiagnosticoRepository();
    await repo.salvar(
      makeDiagnostico({ osId: 'os-A', diagnosticoId: 'diag-A' }),
    );
    await repo.salvar(
      makeDiagnostico({ osId: 'os-B', diagnosticoId: 'diag-B' }),
    );

    const result = await repo.buscarPorOs('os-A');
    expect(result).toHaveLength(1);
    expect(result[0].osId).toBe('os-A');
  });

  it('atualizarStatus não falha para diagnóstico inexistente', async () => {
    const repo = new InMemoryDiagnosticoRepository();
    await expect(
      repo.atualizarStatus('os-x', 'diag-x', DiagnosticoStatus.FALHA),
    ).resolves.not.toThrow();
  });
});
