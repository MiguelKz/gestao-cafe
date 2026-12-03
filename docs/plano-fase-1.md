# Plano — modelo de dados, estrutura e Fase 1

Status: **aprovado** e implementado.

## 1. Lacunas e contradições do prompt

| # | Problema | Decisão proposta |
|---|---|---|
| 1 | O talhão tem "responsável" (3.2), mas funcionários só chegam na Fase 3. | O campo entra na Fase 3, junto com o histórico de atribuições. |
| 2 | A safra tem "colhido" na Fase 1, mas o registro de produção é da Fase 2. | A Fase 1 guarda estimativa e datas. O colhido vem da soma das colheitas, na Fase 2. |
| 3 | O painel da Fase 2 mostra funcionários, máquinas e serviços, que são da Fase 3. | O painel básico mostra só o que já existe e ganha cartões a cada fase. |
| 4 | Há perfis de gerente e operador na Fase 1, sem telas próprias para eles. | A Fase 1 entrega convite e regras de acesso testadas. As telas do operador vêm nas Fases 3 e 4. |
| 5 | A área é calculada pelo mapa, que só chega na Fase 4. | Área informada à mão. O banco já nasce com PostGIS. |
| 6 | "Pés de café" aparece na propriedade e no talhão. | Mostrar o informado na propriedade e a soma dos talhões, sem sobrescrever. |
| 7 | A produtividade usa a área produtiva, que muda a cada ano. | A situação do talhão (formação, produção, recepa) e a área são registradas por safra. |
| 8 | A recuperação de senha precisa de envio de e-mail. | Mailpit no ambiente local. Em produção, um provedor a escolher. |
| 9 | A LGPD pede exclusão de dados; a auditoria e as safras encerradas pedem preservação. | Anonimizar os dados pessoais e manter os registros financeiros. Validar com um advogado. |

## 2. Estrutura de pastas

```
gestao-cafe/
├─ apps/
│  ├─ api/                 Express + Prisma
│  │  ├─ prisma/           esquema, migrações, dados de demonstração
│  │  ├─ src/modules/      auth, membros, propriedades, talhoes, safras, auditoria
│  │  ├─ src/shared/       erros, permissões, validação, banco
│  │  └─ tests/
│  └─ web/                 Next.js + Tailwind
│     ├─ src/app/
│     ├─ src/components/
│     └─ src/lib/
├─ packages/
│  └─ shared/              esquemas Zod, tipos, cálculos puros
├─ docs/
├─ docker-compose.yml      PostgreSQL/PostGIS e Mailpit
└─ package.json            npm workspaces
```

## 3. Modelo de dados

### 3.1 Fase 1

```mermaid
erDiagram
  USUARIO ||--o{ SESSAO : possui
  USUARIO ||--o{ TOKEN_SENHA : solicita
  USUARIO ||--o{ MEMBRO : participa
  PROPRIEDADE ||--o{ MEMBRO : tem
  PROPRIEDADE ||--o{ CONVITE : emite
  PROPRIEDADE ||--o{ TALHAO : contem
  PROPRIEDADE ||--o{ SAFRA : planeja
  SAFRA ||--o{ SAFRA_TALHAO : inclui
  TALHAO ||--o{ SAFRA_TALHAO : participa
  PROPRIEDADE ||--o{ AUDITORIA : registra
```

| Entidade | Campos principais |
|---|---|
| Usuario | nome, email (único), senhaHash, telefone |
| Sessao | usuarioId, hash do token de renovação, expiraEm, revogadaEm |
| TokenSenha | usuarioId, hash, expiraEm, usadoEm |
| Membro | usuarioId, propriedadeId, perfil, permissões extras |
| Convite | propriedadeId, email, perfil, hash, expiraEm, aceitoEm |
| Propriedade | nome, proprietário, município, UF, latitude, longitude, área total, área cafeeira, pés informados, características, observações, fuso |
| Talhao | propriedadeId, nome, código (único na propriedade), área, variedade, pés, espaçamentos, ano de plantio, sistema de cultivo, irrigação, observações |
| Safra | propriedadeId, nome (2026/27), início, fim, início e fim da colheita, status (planejada, aberta, encerrada), observações |
| SafraTalhao | safraId, talhaoId, área, variedade, pés, situação, estimativa em sacas |
| Auditoria | propriedadeId, usuarioId, entidade, registro, ação, antes, depois, motivo, data |

Regras:
- `perfil`: PROPRIETARIO, GERENTE, OPERADOR.
- O isolamento é feito por `Membro`: toda consulta passa por uma verificação de acesso à propriedade. Recurso de outra conta responde 404.
- `SafraTalhao` copia área, variedade e pés, para que editar o talhão não altere o histórico.
- Áreas e quantidades usam `Decimal`.
- Registros com histórico são arquivados, não apagados.

### 3.2 Fases seguintes (visão geral, a detalhar em cada fase)

| Fase | Entidades |
|---|---|
| 2 | Despesa, RateioDespesa, Anexo, Colheita, Venda, ContaReceber |
| 3 | Funcionario, Remuneracao, Atribuicao, Atividade, Apontamento, Pagamento, Maquina, UsoMaquina |
| 4 | AreaGeografica (geometrias), Foto, OperacaoSincronizada |
| 5 | Cotacao, Cenario, Notificacao |

## 4. Fase 1 — Base

| Etapa | Entrega | Como conferir |
|---|---|---|
| 1.1 | Monorepo, Docker Compose, banco e migração inicial | `docker compose up` e a API responde em `/health` |
| 1.2 | Cadastro, login, renovação, saída e recuperação de senha | Testes de integração; e-mail visível no Mailpit |
| 1.3 | Permissões, membros e convites | Testes de isolamento entre duas contas e entre perfis |
| 1.4 | Propriedades e talhões (API e telas) | Criar, consultar, editar e arquivar |
| 1.5 | Safras e talhões participantes | Encerrar uma safra bloqueia a edição; reabrir exige motivo |
| 1.6 | Auditoria, dados de demonstração e README | Conta DEMONSTRAÇÃO carregada por um comando |

**Pronto quando:** dois usuários não enxergam dados um do outro, os testes passam e o README permite subir o sistema do zero.

**Fica de fora:** despesas, custos, vendas, painel, funcionários, máquinas, atividades, mapa, cotações e relatórios.

## 5. Diferenças na implementação

- O `docker compose` sobe o banco e o Mailpit; a API e a aplicação sobem com `npm run dev`.
- A produção estimada fica no talhão de cada safra, não no cadastro do talhão.
- O operador vê só a identificação da propriedade até existirem atribuições (Fase 3).
- Exportação e exclusão de dados (LGPD) e backup não entraram nesta fase.
