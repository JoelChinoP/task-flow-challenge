# Build context: repository root.
FROM node:26.15.1-slim AS base
# Prisma's schema engine links against OpenSSL, which the slim image lacks.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS manifests
RUN npm install --global pnpm@12.31.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY services/api/package.json services/api/
COPY services/web/package.json services/web/

FROM manifests AS build
RUN pnpm install --frozen-lockfile --filter @taskflow/api
COPY services/api services/api
RUN pnpm --filter @taskflow/api build

FROM manifests AS production-deps
RUN pnpm install --frozen-lockfile --prod --filter @taskflow/api

FROM base AS runtime
ENV NODE_ENV=production PORT=3000 CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
COPY --from=production-deps /app/node_modules node_modules
COPY --from=production-deps /app/services/api services/api
COPY --from=build /app/services/api/dist services/api/dist
COPY services/api/prisma.config.ts services/api/
COPY services/api/prisma services/api/prisma
COPY contracts/proto contracts/proto
WORKDIR /app/services/api
USER 1000:1000
EXPOSE 3000
# `exec` replaces the shell, so node is PID 1 and receives SIGTERM.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
