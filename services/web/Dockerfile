# Build context: monorepo root.
FROM node:26.15.1-slim AS build
WORKDIR /repo
RUN npm install --global pnpm@12.31.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY services/web/package.json services/web/
RUN pnpm install --frozen-lockfile --filter @taskflow/web
COPY services/web services/web
RUN pnpm --filter @taskflow/web build

FROM nginx:1.30.9-alpine
COPY infrastructure/nginx/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /repo/services/web/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080
