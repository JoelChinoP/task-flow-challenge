"""Retry policy and the ack / dead-letter decision, without services."""

import asyncio
import logging

import pytest
from factories import message

from taskflow_worker.adapters.amqp import EventConsumer
from taskflow_worker.application import ApplyTaskEvent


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

    def __init__(self, body: bytes) -> None:
        self.body = body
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
