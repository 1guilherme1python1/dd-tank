# syntax=docker/dockerfile:1

ARG NODE_VERSION=22-alpine

# ---------------------------------------------------------------------------
# 1) deps: instala TODAS as dependências (dev incluso) para compilar.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci

# ---------------------------------------------------------------------------
# 2) build: compila shared -> client -> server (ordem do script "build").
# ---------------------------------------------------------------------------
FROM deps AS build
COPY shared shared
COPY client client
COPY server server
RUN npm run build \
 && npm run test -w @ddtank/server

# ---------------------------------------------------------------------------
# 3) prod-deps: somente dependências de produção do server e do shared.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev --workspace @ddtank/server --workspace @ddtank/shared

# ---------------------------------------------------------------------------
# 4) runtime: imagem final enxuta, só o servidor + estáticos do cliente.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/shared/package.json ./shared/package.json
COPY --from=build /app/shared/dist ./shared/dist
COPY --from=build /app/server/package.json ./server/package.json
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/client/dist ./client/dist

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" > /dev/null || exit 1

CMD ["node", "server/dist/index.js"]
