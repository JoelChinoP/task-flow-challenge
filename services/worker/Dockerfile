# Build context: monorepo root.
FROM python:3.15.3-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /usr/local/bin/uv
ENV UV_PYTHON_DOWNLOADS=never UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
WORKDIR /src/services/worker
COPY services/worker/pyproject.toml services/worker/uv.lock ./

FROM build AS protos
RUN uv sync --frozen --only-group dev
COPY contracts/proto /src/contracts/proto
COPY services/worker/scripts/generate_protos.sh scripts/
RUN UV_NO_SYNC=1 scripts/generate_protos.sh

FROM build AS dependencies
# Virtual environments are not relocatable: build it at its final path.
RUN UV_PROJECT_ENVIRONMENT=/app/.venv uv sync --frozen --no-dev

FROM python:3.15.3-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app:/app/generated \
    PATH=/app/.venv/bin:$PATH
WORKDIR /app
COPY --from=dependencies /app/.venv .venv
COPY --from=protos /src/services/worker/generated generated
COPY services/worker/alembic.ini ./
COPY services/worker/migrations migrations
COPY services/worker/taskflow_worker taskflow_worker
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin worker
USER 10001
EXPOSE 50051
CMD ["sh", "-c", "alembic upgrade head && exec python -m taskflow_worker"]
