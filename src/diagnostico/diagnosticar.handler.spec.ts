import { createEnvelope } from '../messaging/message-envelope';
import { InMemoryOutboxStore } from '../messaging/outbox/outbox.store';
import { DiagnosticarHandler } from './diagnosticar.handler';
import { InMemoryDiagnosticoRepository } from './diagnostico.repository';
import { DiagnosticoStatus } from './diagnostico.types';

const servicos = [{ id: 's1', descricao: 'Troca de óleo', precoEstimado: 150 }];
const pecas = [
  { id: 'p1', descricao: 'Filtro de óleo', quantidade: 1, precoUnitario: 40 },
];

function makeHandler() {
  const repository = new InMemoryDiagnosticoRepository();
  const outbox = new InMemoryOutboxStore();
  const handler = new DiagnosticarHandler(repository, outbox);
  return { handler, repository, outbox };
}

describe('DiagnosticarHandler', () => {
  it('salva o diagnóstico com status EM_DIAGNOSTICO e depois DIAGNOSTICO_CONCLUIDO', async () => {
    const { handler, repository } = makeHandler();

    await handler.handle(
      createEnvelope(
        'execucao.diagnosticar',
        { osId: 'os-1', mecanicoId: 'mec-1', servicos, pecas },
        { sagaId: 'saga-1', correlationId: 'corr-1' },
      ),
    );

    const diagnosticos = await repository.buscarPorOs('os-1');
    expect(diagnosticos).toHaveLength(1);
    expect(diagnosticos[0].status).toBe(
      DiagnosticoStatus.DIAGNOSTICO_CONCLUIDO,
    );
    expect(diagnosticos[0].servicos).toEqual(servicos);
    expect(diagnosticos[0].pecas).toEqual(pecas);
  });

  it('envia diagnostico.concluido ao orquestrador propagando sagaId e correlationId', async () => {
    const { handler, outbox } = makeHandler();

    await handler.handle(
      createEnvelope(
        'execucao.diagnosticar',
        { osId: 'os-2', mecanicoId: 'mec-1', servicos, pecas },
        { sagaId: 'saga-2', correlationId: 'corr-2' },
      ),
    );

    const [rec] = await outbox.pullPending(10);
    expect(rec.destination).toBe('orchestrator.replies');
    expect(rec.envelope).toMatchObject({
      type: 'diagnostico.concluido',
      sagaId: 'saga-2',
      correlationId: 'corr-2',
      payload: {
        osId: 'os-2',
        status: DiagnosticoStatus.DIAGNOSTICO_CONCLUIDO,
        servicos,
        pecas,
      },
    });
  });

  it('a resposta inclui o diagnosticoId gerado', async () => {
    const { handler, outbox } = makeHandler();

    await handler.handle(
      createEnvelope(
        'execucao.diagnosticar',
        { osId: 'os-3', mecanicoId: 'mec-1', servicos, pecas },
        { sagaId: 's', correlationId: 'c' },
      ),
    );

    const [rec] = await outbox.pullPending(10);
    expect(rec.envelope.payload).toHaveProperty('diagnosticoId');
    expect(
      typeof (rec.envelope.payload as { diagnosticoId: string }).diagnosticoId,
    ).toBe('string');
  });

  it('type do handler é execucao.diagnosticar', () => {
    const { handler } = makeHandler();
    expect(handler.type).toBe('execucao.diagnosticar');
  });
});
