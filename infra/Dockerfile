# Uma imagem para a API e para o site; o comando de cada serviço está no compose.
FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci

COPY . .
# O endereço da API entra no build do Next (rewrites). Dentro do compose, é o serviço "api".
ENV API_URL=http://api:4100 NEXT_TELEMETRY_DISABLED=1
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx --workspace apps/api prisma generate \
 && npm run build \
 && mkdir -p /dados/uploads && chown -R node:node /dados /app/apps/web/.next

ENV NODE_ENV=production
USER node
