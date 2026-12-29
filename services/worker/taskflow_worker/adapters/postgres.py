"""Task projection stored in PostgreSQL."""

from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    Float,
    Integer,
    MetaData,
    String,
    Table,
    Uuid,
    cast,
    extract,
    func,
    select,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from taskflow_worker.domain import Report, TaskEvent, TaskStatus

metadata = MetaData()

processed_events = Table(
    "processed_events",
    metadata,
    Column("event_id", Uuid, primary_key=True),
    Column("processed_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
)

task_projection = Table(
    "task_projection",
    metadata,
    Column("task_id", Uuid, primary_key=True),
    Column("owner_id", Uuid, nullable=False, index=True),
    Column("version", Integer, nullable=False),
    Column("status", String(16), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    Column("completed_at", DateTime(timezone=True)),
    # Deleted tasks stay as tombstones so a late event cannot restore them.
    Column("deleted_at", DateTime(timezone=True)),
    CheckConstraint("status IN ('PENDING', 'COMPLETED')", name="ck_task_projection_status"),
    CheckConstraint(
        "(status = 'COMPLETED') = (completed_at IS NOT NULL)",
        name="ck_task_projection_completed_at",
    ),
)


def create_engine(database_url: str) -> AsyncEngine:
    return create_async_engine(
        database_url,
        pool_pre_ping=True,
        pool_timeout=2,
        hide_parameters=True,
        connect_args={"timeout": 2, "command_timeout": 5},
    )


class PostgresTaskProjection:
    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine

    async def apply(self, event: TaskEvent) -> bool:
        register = (
            insert(processed_events)
            .values(event_id=event.event_id)
            .on_conflict_do_nothing()
            .returning(processed_events.c.event_id)
        )
        upsert = insert(task_projection).values(
            task_id=event.task_id,
            owner_id=event.owner_id,
            version=event.version,
            status=event.status.value,
            created_at=event.created_at,
            updated_at=event.updated_at,
            completed_at=event.completed_at,
            deleted_at=event.deleted_at,
        )
        # The version check runs under the row lock, so concurrent events cannot overwrite
        # a newer state. Owner and creation date never change.
        upsert = upsert.on_conflict_do_update(
            index_elements=[task_projection.c.task_id],
            set_={
                name: upsert.excluded[name]
                for name in ("version", "status", "updated_at", "completed_at", "deleted_at")
            },
            where=task_projection.c.version < upsert.excluded.version,
        ).returning(task_projection.c.task_id)

        async with self._engine.begin() as connection:
            if (await connection.execute(register)).first() is None:
                return False
            return (await connection.execute(upsert)).first() is not None

    async def report(self, owner_id: UUID) -> Report:
        task = task_projection.c
        resolution = extract("epoch", task.completed_at - task.created_at)
        query = select(
            func.count().filter(task.status == TaskStatus.PENDING.value),
            func.count().filter(task.status == TaskStatus.COMPLETED.value),
            # Pending tasks have no completed_at, and avg() skips nulls.
            cast(func.avg(resolution), Float),
        ).where(task.owner_id == owner_id, task.deleted_at.is_(None))

        async with self._engine.connect() as connection:
            pending, completed, average = (await connection.execute(query)).one()
        return Report(pending, completed, average)
