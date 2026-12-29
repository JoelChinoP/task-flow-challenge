"""Use case: apply a task event, surviving short outages of the projection store."""

import asyncio
import logging
from collections.abc import Sequence
from enum import Enum, auto
from typing import Protocol
from uuid import UUID

from taskflow_worker.domain import Report, TaskEvent

logger = logging.getLogger(__name__)

# 25 s of waiting, plus up to 2 s per attempt when the database does not even answer.
DEFAULT_RETRY_DELAYS = (1, 2, 4, 8, 10)


class TaskProjection(Protocol):
    async def apply(self, event: TaskEvent) -> bool:
        """Applies the event atomically. Returns False for duplicates and older versions."""
        ...

    async def report(self, owner_id: UUID) -> Report: ...


class Outcome(Enum):
    PROCESSED = auto()
    EXHAUSTED = auto()
    # Shutdown interrupted the retries: the broker must keep the message.
    INTERRUPTED = auto()


class ApplyTaskEvent:
    def __init__(
        self,
        projection: TaskProjection,
        stopping: asyncio.Event,
        retry_delays: Sequence[float] = DEFAULT_RETRY_DELAYS,
    ) -> None:
        self._projection = projection
        self._stopping = stopping
        self._retry_delays = retry_delays

    async def __call__(self, event: TaskEvent) -> Outcome:
        for delay in (*self._retry_delays, None):
            try:
                applied = await self._projection.apply(event)
            # Any failure counts as transient: a permanent one just runs out of attempts.
            except Exception as error:
                if delay is None:
                    logger.exception("event_failed event_id=%s", event.event_id)
                    return Outcome.EXHAUSTED
                logger.warning(
                    "event_retry event_id=%s delay_s=%s error=%s",
                    event.event_id,
                    delay,
                    type(error).__name__,
                )
                if await self._stopped_within(delay):
                    return Outcome.INTERRUPTED
            else:
                logger.info(
                    "event_processed event_id=%s task_id=%s version=%d applied=%s",
                    event.event_id,
                    event.task_id,
                    event.version,
                    applied,
                )
                return Outcome.PROCESSED
        raise AssertionError("unreachable")

    async def _stopped_within(self, delay: float) -> bool:
        try:
            async with asyncio.timeout(delay):
                await self._stopping.wait()
        except TimeoutError:
            return False
        return True
