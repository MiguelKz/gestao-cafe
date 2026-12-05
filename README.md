# Gestão da cafeicultura

Sistema de gestão para produtores de café arábica.

- [Especificação](docs/especificacao.md)
- [Plano e decisões da Fase 1](docs/plano-fase-1.md)

**Situação:** Fases 1 a 5 implementadas, além de mensagens entre o proprietário e a equipe, com notificação no aparelho mesmo com o sistema fechado.

- Fase 1: contas, permissões, propriedades, talhões, safras e histórico de alterações.
- Fase 2: despesas com anexos e rateio, colheitas, vendas, caixa e o painel de custo por saca.

- Fase 3: calendário de atividades, funcionários, responsabilidades, horas, pagamentos, máquinas e a área do operador.

- Fase 4: mapa dos talhões, aplicativo de campo que funciona sem internet e fotos.

- Fase 5: cotações, simuladores, alertas de eficiência, relatórios em PDF e Excel e avisos.

Para colocar no ar, com backup e privacidade, veja [docs/producao.md](docs/producao.md).

- [Regras de cálculo da Fase 2](docs/fase-2.md)
- [Regras da operação (Fase 3)](docs/fase-3.md)
- [Mapa e aplicativo de campo (Fase 4)](docs/mapa.md)
- [Mercado, relatórios e avisos (Fase 5)](docs/fase-5.md)

## Jeito mais rápido: tudo no Docker

Só precisa do Docker Desktop aberto. Na pasta do projeto:

```bash
docker compose -f docker-compose.local.yml up -d --build
```

A primeira vez demora alguns minutos. Depois abra http://localhost:3200 e entre com `demo@exemplo.test`
(ou `joao.demo@exemplo.test`, o operador), senha `demonstracao-local`. Os e-mails aparecem em http://localhost:8036.

```bash
docker compose -f docker-compose.local.yml down      # para, mantendo os dados
docker compose -f docker-compose.local.yml down -v   # para e apaga os dados
```

Depois de um `git pull`, rode o `up` com `--build` de novo. É só para testes locais; para publicar, veja
[docs/producao.md](docs/producao.md).

## Requisitos

- Node.js 24
- Docker (com Docker Compose)

## Como rodar

```bash
npm install
npm run preparar            # cria o .env com segredos aleatórios
docker compose up -d --wait # PostgreSQL/PostGIS e Mailpit
npm run banco:migrar
npm run banco:demo          # opcional: dados fictícios
npm run dev
```

| Serviço | Endereço |
|---|---|
| Aplicação | http://localhost:3100 |
| API (saúde) | http://localhost:4100/health |
| E-mails enviados em desenvolvimento (Mailpit) | http://localhost:8035 |
| PostgreSQL | 127.0.0.1:5440 |

### Testar o modo campo sem internet

O service worker só é ligado no build de produção:

```bash
npm run build
npm run dev -w apps/api      # em um terminal
npm run start -w apps/web    # em outro
```

Entre como operador, abra http://localhost:3100/campo, espere carregar e então desligue a rede.

## Demonstração

`npm run banco:demo` cria as contas `demo@exemplo.test` (proprietário), `gerente.demo@exemplo.test`
e `joao.demo@exemplo.test` (operador). A senha é o valor de `DEMO_SENHA` no seu `.env`.
Rodar de novo recria apenas os dados de demonstração. **Não rode em produção.**

## Testes

```bash
npm test          # cálculos, permissões, autenticação e isolamento entre contas
npm run typecheck
```

Os testes de integração usam o banco `cafe_teste`, apagado a cada execução.

Testes de ponta a ponta (usam o Edge instalado; `E2E_NAVEGADOR=chrome` para o Chrome). Precisam do
`docker compose up`, das portas 3100 e 4100 livres e usam o banco `cafe_e2e`:

```bash
npm run test:e2e
```

O teste do armazenamento S3 só roda com `S3_TESTE_ENDPOINT`, `S3_TESTE_BUCKET`, `S3_TESTE_ACCESS_KEY`
e `S3_TESTE_SECRET_KEY` apontando para um servidor de teste.

## Variáveis de ambiente

| Variável | Uso |
|---|---|
| `DATABASE_URL` | Conexão com o PostgreSQL |
| `JWT_SECRET` | Assinatura dos tokens de acesso (32 caracteres ou mais) |
| `WEB_URL` | Endereço da aplicação; usado nos links de e-mail e na verificação de origem |
| `API_PORT`, `API_HOST` | Onde a API escuta (padrão `127.0.0.1:4100`) |
| `API_URL` | Endereço da API visto pelo Next.js (definir antes do `npm run build`) |
| `SMTP_URL`, `EMAIL_REMETENTE` | Envio de e-mail |
| `POSTGRES_PASSWORD` | Senha do banco no Docker Compose |
| `DEMO_SENHA` | Senha das contas de demonstração |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Ativam "Entrar com Google" ([como obter](docs/login-google.md)) |
| `AWESOMEAPI_KEY` | Opcional. Dólar do momento (botão "Atualizar") sem o cache de 1 minuto da [AwesomeAPI](https://docs.awesomeapi.com.br) |
| `COTA_ARQUIVOS_MB` | Espaço para anexos e fotos por proprietário (padrão 2048) |
| `UPLOAD_DIR` | Pasta dos anexos (padrão `uploads/`; inclua no backup) |

## Segurança

- Sessão em cookies `httpOnly` e `SameSite=Strict`: acesso de 15 minutos e renovação rotativa.
- Senhas com bcrypt; tokens de sessão, senha e convite guardados só como hash.
- Toda consulta de propriedade passa por `apps/api/src/shared/acesso.ts`.

## Produção

Ver [docs/producao.md](docs/producao.md). O `npm audit` aponta um alerta alto na biblioteca `effect`, usada pela
ferramenta de linha de comando do Prisma; reavalie ao atualizar o Prisma.
