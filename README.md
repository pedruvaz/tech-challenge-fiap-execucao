# execucao

Microsserviço de **Execução e Produção** do Tech Challenge FIAP Fase 4.  
NestJS 11 · TypeScript · DynamoDB · SQS · OpenTelemetry.

Responsável por: registrar o diagnóstico do mecânico, reservar peças, gerenciar a fila de execução e comunicar a finalização da OS ao orquestrador.

---

## Papel na Saga

O serviço participa da saga orquestrada pelo OS Service. Recebe comandos via SQS e responde em `orchestrator.replies`.

```
Orquestrador (OS Service)
  │
  ├─► execucao.diagnosticar ──► DiagnosticarHandler
  │       └── resposta: diagnostico.concluido (serviços + peças)
  │
  ├─► execucao.executar ──────► ExecutarHandler
  │       ├── sucesso:  execucao.finalizada  (OS vai para "finalizada")
  │       └── falha:    execucao.falhaPecas  (orquestrador dispara compensações)
  │
  └─► execucao.liberarPecas ──► LiberarPecasHandler  (compensação, idempotente)
          └── resposta: execucao.pecasLiberadas
```

### Fluxo feliz

```
diagnosticar ──► [EM_DIAGNOSTICO → DIAGNOSTICO_CONCLUIDO]
                        │
                        ▼
executar ──► [reserva peças] ──► [AGUARDANDO → EM_EXECUCAO → CONCLUIDA]
                                          │
                                          ▼
                                 execucao.finalizada → OS Service
```

### Compensação (falta de peça)

```
executar ──► [tentativa de reserva falha] ──► rollback das reservas parciais
                                                      │
                                                      ▼
                                             execucao.falhaPecas → Orquestrador
                                                      │
                                                      ▼
                                             execucao.liberarPecas (idempotente)
```

---

## Arquitetura do serviço

```
src/
├── diagnostico/
│   ├── diagnostico.types.ts          # tipos de domínio
│   ├── diagnostico.repository.ts     # porta abstrata + DynamoDB + InMemory (testes)
│   ├── diagnosticar.handler.ts       # consome execucao.diagnosticar
│   └── diagnostico.module.ts
│
├── execucao/
│   ├── execucao.types.ts             # tipos, enums de status, payloads
│   ├── estoque.repository.ts         # reserva atômica (ConditionExpression) + idempotência
│   ├── fila-execucao.repository.ts   # fila com GSI por status
│   ├── executar.handler.ts           # consome execucao.executar
│   ├── liberar-pecas.handler.ts      # consome execucao.liberarPecas (compensação)
│   ├── execucao.controller.ts        # GET /execucao/fila
│   └── execucao.module.ts
│
└── messaging/                        # infraestrutura herdada do template
    ├── adapters/sqs/                 # SqsConsumer + SqsMessagePublisher
    ├── adapters/in-memory/           # InMemoryMessageBus (dev/testes)
    ├── outbox/                       # OutboxStore + OutboxRelay
    └── idempotency/                  # ProcessedMessageStore
```

Cada handler implementa `MessageHandler<T>` e é roteado pelo `MessageDispatcher` pelo campo `type` do envelope. Nenhum handler publica diretamente: grava no `OutboxStore` e o `OutboxRelay` publica (at-least-once). Idempotência garantida pelo `ProcessedMessageStore`.

---

## Por que DynamoDB e modelo de acesso

**Escolha:** DynamoDB foi escolhido por ser a base NoSQL obrigatória do projeto e por se encaixar perfeitamente nos padrões de acesso da execução:

- **Acesso por OS** — busca individual de diagnóstico/execução por `osId`: chave primária resolve em O(1) sem full scan.
- **Fila por status** — listagem da fila filtrando por status (AGUARDANDO, EM_EXECUCAO, etc.): GSI evita varredura de toda a tabela.
- **Reserva sem corrida** — `ConditionExpression` garante que dois handlers simultâneos nunca decrementam além do estoque disponível, sem pessimistic locking e sem perda de throughput.

### Modelo de chaves

#### Tabela `execucao-diagnosticos`

| Chave | Valor | Acesso |
|---|---|---|
| PK | `OS#{osId}` | Busca diagnóstico de uma OS |
| SK | `DIAGNOSTICO#{diagnosticoId}` | Ponto único do item |
| GSI1PK | `STATUS#{status}` | Fila por status |
| GSI1SK | `createdAt` | Ordenação por chegada |

#### Tabela `execucao-estoque`

| Chave | Valor | Acesso |
|---|---|---|
| PK | `PECA#{pecaId}` | Estoque de uma peça |
| SK | `ESTOQUE` | Item de quantidade |
| PK | `RESERVA#{osId}` | Reservas de uma OS |
| SK | `PECA#{pecaId}` | Reserva de peça específica |

A reserva usa `TransactWriteCommand` com dois itens em uma única transação:
1. `Update` no item de estoque com `ConditionExpression: quantidadeDisponivel >= :qtd` → decrementa somente se houver quantidade suficiente.
2. `Put` no item de reserva com `ConditionExpression: attribute_not_exists(PK)` → impede reserva duplicada.

A liberação é idempotente: o `ConditionExpression: status = 'ATIVA'` impede que uma segunda chamada reverta o estoque uma vez que a reserva já foi marcada como `LIBERADA`.

#### Tabela `execucao-fila`

| Chave | Valor | Acesso |
|---|---|---|
| PK | `OS#{osId}` | Execução de uma OS |
| SK | `EXECUCAO#{execucaoId}` | Item único |
| GSI1PK | `STATUS#{status}` | Fila por status |
| GSI1SK | `createdAt` | Ordenação por chegada |

---

## Endpoints HTTP

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/execucao/fila` | Lista a fila de execução (todos os status) |
| `GET` | `/execucao/fila?status=AGUARDANDO` | Filtra por status |
| `GET` | `/health/live` | Liveness probe |
| `GET` | `/health/ready` | Readiness probe (inclui driver de mensageria) |
| `GET` | `/docs` | Swagger UI |
| `GET` | `/docs-json` | OpenAPI JSON |

Coleção Postman: [`postman/execucao.postman_collection.json`](postman/execucao.postman_collection.json)

---

## Variáveis de ambiente

Ver [`.env.example`](.env.example).

| Env | Default | Descrição |
|---|---|---|
| `PORT` | `3000` | Porta HTTP |
| `MESSAGING_DRIVER` | `memory` | `memory` (dev/testes) ou `sqs` (produção) |
| `MESSAGING_INBOUND_QUEUE` | `execucao.commands` | Fila de entrada (nome lógico) |
| `MESSAGING_INBOUND_QUEUE_URL` | — | URL SQS da fila de entrada |
| `DYNAMODB_DRIVER` | `memory` | `memory` (dev/testes) ou `dynamodb` |
| `DYNAMODB_ENDPOINT` | — | Endpoint do DynamoDB Local (`http://localhost:8000`) |
| `DYNAMODB_TABLE_DIAGNOSTICOS` | `execucao-diagnosticos` | Tabela de diagnósticos |
| `DYNAMODB_TABLE_ESTOQUE` | `execucao-estoque` | Tabela de estoque e reservas |
| `DYNAMODB_TABLE_FILA` | `execucao-fila` | Tabela da fila de execução |
| `AWS_REGION` | `us-east-1` | Região AWS |
| `OTEL_SERVICE_NAME` | `execucao` | Nome no log e nos traces |

---

## Rodando local

```bash
cp .env.example .env
npm ci
npm run start:dev
```

Com DynamoDB Local (docker compose):

```bash
docker compose up --build
```

Endpoints disponíveis:
- API: `http://localhost:3000`
- Swagger: `http://localhost:3000/docs`
- DynamoDB Local: `http://localhost:8000`

---

## Testes e cobertura

```bash
npm run test:cov   # unitários com threshold global de 80%
npm run test:e2e   # fluxo e2e via InMemoryMessageBus
```

Cobertura atual (62 testes, 19 suites):

```
-----------------------------|---------|----------|---------|---------|
File                         | Stmts   | Branch   | Funcs   | Lines   |
-----------------------------|---------|----------|---------|---------|
All files                    |   97.42 |    80.00 |   90.66 |   97.04 |
 diagnostico                 |   86.95 |    81.25 |   58.33 |   85.00 |
 execucao                    |   96.66 |    77.41 |   90.00 |   96.15 |
 health                      |  100.00 |    76.47 |  100.00 |  100.00 |
 messaging                   |  100.00 |    92.85 |  100.00 |  100.00 |
 saga-context                |  100.00 |   100.00 |  100.00 |  100.00 |
-----------------------------|---------|----------|---------|---------|
```

Cenários cobertos:
- Diagnóstico: salva com EM_DIAGNOSTICO → DIAGNOSTICO_CONCLUIDO; propaga sagaId/correlationId
- Reserva com estoque: desconta quantidade, enfileira OS, emite `execucao.finalizada`
- Falta de peça: reverte reservas parciais, emite `execucao.falhaPecas`, não enfileira
- Liberação repetida: idempotente — segunda chamada não duplica o estoque
- Fila de execução: listar todos / filtrar por status
- Estoque: reserva, falta, liberação, busca

---

## CI/CD

Pipeline em [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

| Job | O que faz |
|---|---|
| `Lint` | `eslint` em todo o `src/` |
| `Build` | `nest build` |
| `Testes` | `test:cov` (threshold 80%) + `test:e2e`; artefato `coverage/` retido 7 dias |
| `Build da imagem Docker` | `docker build` para validar o Dockerfile |

SonarCloud, push no ECR e deploy no EKS entram pelo workflow reutilizável (KAN-87).  
Configuração do Sonar: [`sonar-project.properties`](sonar-project.properties).

Branches protegidas: `main` exige PR com 1 aprovação e os 4 checks acima passando.

---

## Saga Pattern — estratégia

O serviço usa **saga orquestrada**: o OS Service centraliza a lógica de compensação e coordena os passos. Este serviço apenas reage a comandos e responde com eventos de sucesso ou falha, sem conhecer os outros participantes da saga.

Compensação implementada: `execucao.liberarPecas` desfaz as reservas de peças quando o orquestrador sinaliza rollback (pagamento rejeitado, cancelamento de OS, etc.). A operação é **idempotente** — pode ser reenviada múltiplas vezes pelo orquestrador sem efeito colateral.
