"""Projection against a real PostgreSQL. TEST_DATABASE_URL must be disposable: it is truncated."""

import asyncio
import os
from datetime import timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from factories import task_event
from sqlalchemy import text

from taskflow_worker.adapters.postgres import PostgresTaskProjection, create_engine
from taskflow_worker.domain import Report

DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "")

pytestmark = pytest.mark.skipif(not DATABASE_URL, reason="TEST_DATABASE_URL is not set")

MINUTE = timedelta(minutes=1)


@pytest.fixture(scope="module", autouse=True)
def migrated_database():
    config = Config(Path(__file__).parent.parent / "alembic.ini")
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("DATABASE_URL", DATABASE_URL)
        command.upgrade(config, "head")
        # Fails if the migration and the table definitions drift apart.
        command.check(config)


def run(scenario):
    async def main():
        engine = create_engine(DATABASE_URL)
        try:
            async with engine.begin() as connection:
                await connection.execute(text("TRUNCATE processed_events, task_projection"))
            await scenario(PostgresTaskProjection(engine))
        finally:
            await engine.dispose()

    asyncio.run(main())


def test_one_pending_and_two_completed_in_10_and_20_minutes():
    async def scenario(projection):
        owner = uuid4()
        await projection.apply(task_event(owner_id=owner))
        await projection.apply(task_event(owner_id=owner, version=2, completed_after=10 * MINUTE))
        await projection.apply(task_event(owner_id=owner, version=2, completed_after=20 * MINUTE))

        assert await projection.report(owner) == Report(1, 2, 900.0)

    run(scenario)


def test_average_is_unset_without_completed_tasks():
    async def scenario(projection):
        owner = uuid4()
        assert await projection.report(owner) == Report(0, 0, None)

        await projection.apply(task_event(owner_id=owner))
        assert await projection.report(owner) == Report(1, 0, None)

    run(scenario)


def test_duplicate_is_ignored_even_with_a_newer_version():
    async def scenario(projection):
        owner, task, event = uuid4(), uuid4(), uuid4()
        ids = {"owner_id": owner, "task_id": task, "event_id": event}

        assert await projection.apply(task_event(**ids))
        assert not await projection.apply(task_event(**ids, version=2, completed_after=MINUTE))
        assert await projection.report(owner) == Report(1, 0, None)

    run(scenario)


def test_older_version_arriving_late_is_ignored():
    async def scenario(projection):
        owner, task = uuid4(), uuid4()
        ids = {"owner_id": owner, "task_id": task}

        assert await projection.apply(task_event(**ids, version=2, completed_after=MINUTE))
        assert not await projection.apply(task_event(**ids, version=1))
        assert await projection.report(owner) == Report(0, 1, 60.0)

    run(scenario)


def test_reopening_and_completing_again_uses_the_last_completion():
    async def scenario(projection):
        owner, task = uuid4(), uuid4()
        ids = {"owner_id": owner, "task_id": task}

        await projection.apply(task_event(**ids, version=2, completed_after=MINUTE))
        await projection.apply(task_event(**ids, version=3))
        assert await projection.report(owner) == Report(1, 0, None)

        await projection.apply(task_event(**ids, version=4, completed_after=5 * MINUTE))
        assert await projection.report(owner) == Report(0, 1, 300.0)

    run(scenario)


@pytest.mark.parametrize("seen_before", [True, False])
def test_late_event_does_not_restore_a_deleted_task(seen_before):
    async def scenario(projection):
        owner, task = uuid4(), uuid4()
        ids = {"owner_id": owner, "task_id": task}

        if seen_before:
            await projection.apply(task_event(**ids))
        await projection.apply(task_event(**ids, version=3, completed_after=MINUTE, deleted=True))
        assert not await projection.apply(task_event(**ids, version=2, completed_after=MINUTE))
        assert await projection.report(owner) == Report(0, 0, None)

    run(scenario)


def test_concurrent_deliveries_converge_to_the_highest_version():
    async def scenario(projection):
        owner, task = uuid4(), uuid4()
        events = [
            task_event(
                owner_id=owner,
                task_id=task,
                version=version,
                completed_after=version * MINUTE if version % 2 == 0 else None,
            )
            for version in range(1, 21)
        ]

        applied = await asyncio.gather(*(projection.apply(event) for event in events * 3))

        assert await projection.report(owner) == Report(0, 1, 20 * 60.0)
        assert 1 <= sum(applied) <= len(events)

    run(scenario)


def test_owners_are_isolated():
    async def scenario(projection):
        ana, bob = uuid4(), uuid4()
        await projection.apply(task_event(owner_id=ana, version=2, completed_after=MINUTE))
        await projection.apply(task_event(owner_id=bob))

        assert await projection.report(ana) == Report(0, 1, 60.0)
        assert await projection.report(bob) == Report(1, 0, None)

    run(scenario)
