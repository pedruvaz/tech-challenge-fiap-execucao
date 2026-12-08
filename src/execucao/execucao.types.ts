export enum ExecucaoStatus {
  AGUARDANDO = 'AGUARDANDO',
  EM_EXECUCAO = 'EM_EXECUCAO',
  CONCLUIDA = 'CONCLUIDA',
  FALHA_ESTOQUE = 'FALHA_ESTOQUE',
}

export type ItemReserva = {
  pecaId: string;
  quantidade: number;
};

// Payload do comando recebido do orquestrador
export type ExecutarPayload = {
  osId: string;
  mecanicoId: string;
  pecas: ItemReserva[];
};

// Payload do comando de compensação
export type LiberarPecasPayload = {
  osId: string;
  pecas: ItemReserva[];
};

// Entidade da fila de execução
export type FilaExecucao = {
  osId: string;
  execucaoId: string;
  mecanicoId: string;
  pecas: ItemReserva[];
  status: ExecucaoStatus;
  sagaId: string;
  correlationId: string;
  createdAt: string;
  updatedAt: string;
};

// Respostas ao orquestrador
export type ExecucaoFinalizada = {
  osId: string;
  execucaoId: string;
};

export type ExecucaoFalhaPecas = {
  osId: string;
  pecasFaltantes: string[];
};

export type PecasLiberadas = {
  osId: string;
};
