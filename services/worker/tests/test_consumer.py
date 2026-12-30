"""Retry policy and the ack / dead-letter decision, without services."""

import asyncio
import json
import logging

import pytest
from factories import message

from taskflow_worker.adapters.amqp import EventConsumer
from taskflow_worker.application import ApplyTaskEvent
from taskflow_worker.config import JsonFormatter
from taskflow_worker.domain import parse_uuid


class FlakyProjection:
    def __init__(self, failures: int) -> None:
        self.failures = failures
        self.calls = 0

    async def apply(self, event) -> bool:
        self.calls += 1
        if self.calls <= self.failures:
            raise ConnectionRefusedError
        return True


class Delivery:
    message_id = "message"

    def __init__(self, body: bytes, correlation_id: str | None = None) -> None:
        self.body = body
        self.correlation_id = correlation_id
        self.settled: list[str] = []

    async def ack(self) -> None:
        self.settled.append("ack")

    async def reject(self, requeue: bool) -> None:
        self.settled.append("requeue" if requeue else "dead-letter")


def consume(projection, body=None, *, retry_delays=(0, 0), stop_after=None) -> list[str]:
    async def scenario() -> list[str]:
        stopping = asyncio.Event()
        if stop_after is not None:
            asyncio.get_running_loop().call_later(stop_after, stopping.set)
        consumer = EventConsumer("", ApplyTaskEvent(projection, stopping, retry_delays))
        delivery = Delivery(message().SerializeToString() if body is None else body)
        async with asyncio.timeout(5):
            await consumer.on_message(delivery)
        return delivery.settled

    return asyncio.run(scenario())


def test_each_message_keeps_its_own_trace_id():
    """Deliveries run interleaved, as with a prefetch above one, and one has a malformed id."""
    seen = {}

    class Projection:
        async def apply(self, event) -> bool:
            for _ in range(3):
                await asyncio.sleep(0)
            entry = json.loads(JsonFormatter().format(logging.makeLogRecord({"msg": "applying"})))
            seen[event.event_id] = entry.get("traceId")
            return True

    ids = ["ab" * 16, "cd" * 16, "not an id\ninjected"]
    events = [message() for _ in ids]

    async def scenario() -> None:
        consumer = EventConsumer("", ApplyTaskEvent(Projection(), asyncio.Event()))
        async with asyncio.TaskGroup() as group:
            for event, correlation_id in zip(events, ids, strict=True):
                delivery = Delivery(event.SerializeToString(), correlation_id)
                group.create_task(consumer.on_message(delivery))

    asyncio.run(scenario())

    assert [seen[parse_uuid(event.event_id)] for event in events] == ["ab" * 16, "cd" * 16, None]


@pytest.mark.parametrize("failures", [0, 1, 2])
def test_acks_once_applied(failures):
    projection = FlakyProjection(failures)

    assert consume(projection) == ["ack"]
    assert projection.calls == failures + 1


def test_dead_letters_when_retries_run_out(caplog):
    source = message()
    projection = FlakyProjection(failures=100)

    with caplog.at_level(logging.ERROR):
        assert consume(projection, source.SerializeToString()) == ["dead-letter"]

    assert projection.calls == 3
    assert source.event_id in caplog.text


def test_dead_letters_invalid_messages_without_retrying():
    projection = FlakyProjection(failures=0)

    assert consume(projection, b"garbage") == ["dead-letter"]
    assert projection.calls == 0


def test_shutdown_during_backoff_leaves_the_message_unsettled():
    projection = FlakyProjection(failures=100)

    assert consume(projection, retry_delays=(60,), stop_after=0.01) == []
    assert projection.calls == 1
