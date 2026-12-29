import asyncio

from alembic import context
from sqlalchemy import Connection

from taskflow_worker.adapters.postgres import create_engine, metadata
from taskflow_worker.config import configure_logging, database_url


def run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=metadata)
    with context.begin_transaction():
        context.run_migrations()


async def main() -> None:
    engine = create_engine(database_url())
    async with engine.connect() as connection:
        await connection.run_sync(run_migrations)
    await engine.dispose()


configure_logging()
asyncio.run(main())
