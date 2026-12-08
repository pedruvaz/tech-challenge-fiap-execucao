export enum DiagnosticoStatus {
  EM_DIAGNOSTICO = 'EM_DIAGNOSTICO',
  DIAGNOSTICO_CONCLUIDO = 'DIAGNOSTICO_CONCLUIDO',
  FALHA = 'FALHA',
}

export type ServicoItem = {
  id: string;
  descricao: string;
  precoEstimado: number;
};

export type PecaItem = {
  id: string;
  descricao: string;
  quantidade: number;
  precoUnitario: number;
};

export type Diagnostico = {
  osId: string;
  diagnosticoId: string;
  status: DiagnosticoStatus;
  mecanicoId: string;
  servicos: ServicoItem[];
  pecas: PecaItem[];
  sagaId: string;
  correlationId: string;
  createdAt: string;
  updatedAt: string;
};

// Payload do comando recebido do orquestrador
export type DiagnosticarPayload = {
  osId: string;
  mecanicoId: string;
  servicos: ServicoItem[];
  pecas: PecaItem[];
};

// Payload da resposta enviada ao orquestrador
export type DiagnosticoConcluido = {
  osId: string;
  diagnosticoId: string;
  status: DiagnosticoStatus;
  servicos: ServicoItem[];
  pecas: PecaItem[];
};
