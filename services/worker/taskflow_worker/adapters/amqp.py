"""Consumes task events from RabbitMQ. The topology belongs to infrastructure/rabbitmq."""

import asyncio
import logging
from datetime import UTC, datetime
from uuid import UUID

import aio_pika
from aio_pika.abc import AbstractIncomingMessage, AbstractQueue
from events.v1 import task_event_pb2 as pb
from google.protobuf.message import DecodeError
from google.protobuf.timestamp_pb2 import Timestamp

from taskflow_worker.application import ApplyTaskEvent, Outcome
from taskflow_worker.config import set_trace_id
from taskflow_worker.domain import InvalidEvent, TaskEvent, TaskStatus, parse_uuid

logger = logging.getLogger(__name__)

QUEUE = "analytics.tasks"
PREFETCH = 10
CONNECT_TIMEOUT = 10
DRAIN_TIMEOUT = 4
CLOSE_TIMEOUT = 2
RECONNECT_DELAY_MIN = 1
RECONNECT_DELAY_MAX = 15

# Status that each type of event leaves the task in. A deletion keeps the last one.
_STATUSES_BY_TYPE = {
    pb.TASK_EVENT_TYPE_CREATED: {pb.TASK_STATUS_PENDING},
    pb.TASK_EVENT_TYPE_COMPLETED: {pb.TASK_STATUS_COMPLETED},
    pb.TASK_EVENT_TYPE_REOPENED: {pb.TASK_STATUS_PENDING},
    pb.TASK_EVENT_TYPE_DELETED: {pb.TASK_STATUS_PENDING, pb.TASK_STATUS_COMPLETED},
}
_STATUSES = {
    pb.TASK_STATUS_PENDING: TaskStatus.PENDING,
    pb.TASK_STATUS_COMPLETED: TaskStatus.COMPLETED,
}


def decode_event(body: bytes) -> TaskEvent:
    try:
        message = pb.TaskEvent.FromString(body)
    except DecodeError as error:
        raise InvalidEvent("body is not a TaskEvent") from error

    if message.type not in _STATUSES_BY_TYPE:
        raise InvalidEvent("unknown type")
    if message.status not in _STATUSES_BY_TYPE[message.type]:
        raise InvalidEvent("status does not match the type")
    occurred_at = _timestamp(message, "occurred_at")
    return TaskEvent(
        event_id=_uuid(message, "event_id"),
        task_id=_uuid(message, "task_id"),
        owner_id=_uuid(message, "owner_id"),
        version=message.task_version,
        status=_STATUSES[message.status],
        created_at=_timestamp(message, "created_at"),
        updated_at=occurred_at,
        completed_at=(
            _timestamp(message, "completed_at") if message.HasField("completed_at") else None
        ),
        deleted_at=occurred_at if message.type == pb.TASK_EVENT_TYPE_DELETED else None,
    )


def _uuid(message: pb.TaskEvent, field: str) -> UUID:
    try:
        return parse_uuid(getattr(message, field))
    except ValueError as error:
        raise InvalidEvent(f"{field} is not a UUID") from error


def _timestamp(message: pb.TaskEvent, field: str) -> datetime:
    if not message.HasField(field):
        raise InvalidEvent(f"{field} is missing")
    value: Timestamp = getattr(message, field)
    try:
        return value.ToDatetime(tzinfo=UTC)
    except (ValueError, OverflowError) as error:
        raise InvalidEvent(f"{field} is out of range") from error


class EventConsumer:
    def __init__(self, url: str, apply_event: ApplyTaskEvent) -> None:
        self._url = url
        self._apply_event = apply_event
        self._in_flight: set[asyncio.Task] = set()

    async def run(self) -> None:
        """Consumes until cancelled, reconnecting whenever the broker goes away.

        aio-pika's robust connection is not used: it does not restore consumers of queues
        obtained without declaring them, and it retries at a fixed interval.
        """
        delay = RECONNECT_DELAY_MIN
        while True:
            started = asyncio.Event()
            try:
                await self._consume(started)
                reason = "connection lost"
            except Exception as error:
                # Only the type: the message could carry connection details.
                reason = type(error).__name__
            if started.is_set():
                delay = RECONNECT_DELAY_MIN
            logger.warning("broker_unavailable reason=%r retry_in_s=%d", reason, delay)
            await asyncio.sleep(delay)
            delay = min(delay * 2, RECONNECT_DELAY_MAX)

    async def _consume(self, started: asyncio.Event) -> None:
        """Returns when the connection, the channel or the consumer is lost."""
        lost = asyncio.Event()

        def on_lost(*_: object) -> None:
            lost.set()

        connection = await aio_pika.connect(self._url, timeout=CONNECT_TIMEOUT)
        try:
            connection.close_callbacks.add(on_lost)
            async with asyncio.timeout(CONNECT_TIMEOUT):
                channel = await connection.channel()
                channel.close_callbacks.add(on_lost)
                (await channel.get_underlay_channel()).on_consumer_cancel_callbacks.add(on_lost)
                await channel.set_qos(prefetch_count=PREFETCH)
                # ensure=False: the broker user has no permission to declare.
                queue = await channel.get_queue(QUEUE, ensure=False)
                tag = await queue.consume(self.on_message)
            started.set()
            logger.info("consumer_started queue=%s", QUEUE)
            try:
                await lost.wait()
            except asyncio.CancelledError:
                await self._drain(queue, tag)
                raise
        finally:
            # Whatever is still unacknowledged goes back to the queue here.
            try:
                async with asyncio.timeout(CLOSE_TIMEOUT):
                    await connection.close()
            except Exception as error:
                logger.warning("broker_close_failed error=%s", type(error).__name__)

    async def _drain(self, queue: AbstractQueue, tag: str) -> None:
        try:
            await queue.cancel(tag, timeout=CLOSE_TIMEOUT)
        except Exception as error:
            logger.warning("consumer_cancel_failed error=%s", type(error).__name__)
        if self._in_flight:
            await asyncio.wait(self._in_flight, timeout=DRAIN_TIMEOUT)
        logger.info("consumer_stopped in_flight=%d", len(self._in_flight))

    async def on_message(self, message: AbstractIncomingMessage) -> None:
        task = asyncio.current_task()
        self._in_flight.add(task)
        try:
            await self._settle(message)
        except Exception as error:
            # The channel closed under us; the redelivery is deduplicated by event_id.
            logger.warning("settle_failed error=%s", type(error).__name__)
        finally:
            self._in_flight.discard(task)

    async def _settle(self, message: AbstractIncomingMessage) -> None:
        set_trace_id(message.correlation_id)
        try:
            event = decode_event(message.body)
        except InvalidEvent as error:
            logger.error("event_invalid message_id=%r reason=%r", message.message_id, str(error))
            await message.reject(requeue=False)
            return

        match await self._apply_event(event):
            case Outcome.PROCESSED:
                await message.ack()
            case Outcome.EXHAUSTED:
                await message.reject(requeue=False)
            case Outcome.INTERRUPTED:
                logger.info("event_returned event_id=%s", event.event_id)
