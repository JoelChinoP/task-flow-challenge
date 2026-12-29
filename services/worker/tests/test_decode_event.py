from datetime import timedelta

import pytest
from events.v1 import task_event_pb2 as pb
from factories import CREATED_AT, message
from google.protobuf.timestamp_pb2 import Timestamp

from taskflow_worker.adapters.amqp import decode_event
from taskflow_worker.domain import InvalidEvent, TaskStatus


def test_decodes_a_completed_task():
    source = message()

    event = decode_event(source.SerializeToString())

    assert str(event.event_id) == source.event_id
    assert str(event.task_id) == source.task_id
    assert str(event.owner_id) == source.owner_id
    assert event.version == 2
    assert event.status is TaskStatus.COMPLETED
    assert event.created_at == CREATED_AT
    assert event.completed_at == CREATED_AT + timedelta(minutes=10)
    assert event.updated_at == CREATED_AT + timedelta(minutes=10)
    assert event.deleted_at is None


def test_deletion_keeps_the_last_status():
    event = decode_event(message(type=pb.TASK_EVENT_TYPE_DELETED).SerializeToString())

    assert event.deleted_at == CREATED_AT + timedelta(minutes=10)
    assert event.status is TaskStatus.COMPLETED


@pytest.mark.parametrize(
    "overrides",
    [
        {"event_id": None},
        {"event_id": "not-a-uuid"},
        {"task_id": "\0" * 36},
        {"owner_id": "{0d7f0f0e-8f0c-4c39-9b1a-2f5a5e6f7a01}"},
        {"type": None},
        {"type": 99},
        {"status": None},
        {"status": 99},
        {"task_version": None},
        {"task_version": -1},
        {"occurred_at": None},
        {"created_at": None},
        {"created_at": Timestamp(seconds=2**62)},
        {"completed_at": None},
        {"completed_at": CREATED_AT - timedelta(seconds=1)},
        {"status": pb.TASK_STATUS_PENDING},
        {"status": pb.TASK_STATUS_PENDING, "completed_at": None},
        {"type": pb.TASK_EVENT_TYPE_CREATED},
        {"type": pb.TASK_EVENT_TYPE_REOPENED},
    ],
    ids=str,
)
def test_rejects_invalid_fields(overrides):
    with pytest.raises(InvalidEvent):
        decode_event(message(**overrides).SerializeToString())


@pytest.mark.parametrize("body", [b"", b"\0", b"not protobuf", b"\0" * 5_000_000, b"\xff" * 1000])
def test_rejects_garbage(body):
    with pytest.raises(InvalidEvent):
        decode_event(body)
