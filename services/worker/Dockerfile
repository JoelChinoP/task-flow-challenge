# Build context: repository root.
FROM ghcr.io/astral-sh/uv:0.14.0-trixie-slim AS build
# uv brings a self-contained Python, which the final image needs because it has none.
# Virtual environments are not relocatable: this one is built at its final path.
ENV UV_PYTHON=3.15.3 UV_PYTHON_INSTALL_DIR=/python UV_MANAGED_PYTHON=1 \
    UV_PROJECT_ENVIRONMENT=/app/.venv UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
WORKDIR /src/services/worker
COPY services/worker/pyproject.toml services/worker/uv.lock ./
RUN uv sync --frozen
COPY contracts/proto /src/contracts/proto
COPY services/worker/scripts scripts
RUN scripts/generate_protos.sh
# Leaves only what runs in production.
RUN uv sync --frozen --no-dev

# glibc and libstdc++, without shell or package manager. Pinned, as its tags move.
FROM gcr.io/distroless/cc-debian13:nonroot@sha256:147226966a55b5d45e282d5c504872f2b0abcc2ef2a3a7eba44f8e175f872bdd
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app:/app/generated
WORKDIR /app
COPY --from=build /python /python
COPY --from=build /app/.venv .venv
COPY --from=build /src/services/worker/generated generated
COPY services/worker/alembic.ini ./
COPY services/worker/migrations migrations
COPY services/worker/taskflow_worker taskflow_worker
USER 10001:10001
EXPOSE 50051
ENTRYPOINT ["/app/.venv/bin/python", "-m"]
# Migrations: alembic upgrade head
CMD ["taskflow_worker"]
