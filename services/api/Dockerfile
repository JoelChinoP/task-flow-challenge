# Build context: repository root.
FROM node:26.15.1-slim AS build
WORKDIR /app
RUN npm install --global pnpm@12.31.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY services/api/package.json services/api/
RUN pnpm install --frozen-lockfile --filter @taskflow/api
COPY services/api services/api
RUN pnpm --filter @taskflow/api build
# Reinstalled from scratch: pruning in place leaves development tools behind.
RUN rm -rf node_modules services/api/node_modules && pnpm install --frozen-lockfile --prod --filter @taskflow/api

# Node 26.15.1 and OpenSSL, without shell or package manager. Pinned, as its tags move.
FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
ENV NODE_ENV=production CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
WORKDIR /app/services/api
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/services/api/node_modules node_modules
COPY --from=build /app/services/api/dist dist
COPY services/api/package.json services/api/prisma.config.ts ./
COPY services/api/prisma prisma
COPY contracts/proto /app/contracts/proto
USER 1000:1000
EXPOSE 3000
# The entrypoint is node. Migrations: node_modules/prisma/build/index.js migrate deploy
CMD ["dist/main.js"]
