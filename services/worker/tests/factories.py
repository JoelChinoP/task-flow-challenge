from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from events.v1 import task_event_pb2 as pb

from taskflow_worker.domain import TaskEvent, TaskStatus

CREATED_AT = datetime(2026, 12, 29, 10, 0, tzinfo=UTC)


def task_event(
    *,
    event_id: UUID | None = None,
    task_id: UUID | None = None,
    owner_id: UUID | None = None,
    version: int = 1,
    completed_after: timedelta | None = None,
    deleted: bool = False,
) -> TaskEvent:
    updated_at = CREATED_AT + (completed_after or timedelta())
    return TaskEvent(
        event_id=event_id or uuid4(),
        task_id=task_id or uuid4(),
        owner_id=owner_id or uuid4(),
        version=version,
        status=TaskStatus.PENDING if completed_after is None else TaskStatus.COMPLETED,
        created_at=CREATED_AT,
        updated_at=updated_at,
        completed_at=None if completed_after is None else CREATED_AT + completed_after,
        deleted_at=updated_at if deleted else None,
    )


def message(**overrides: object) -> pb.TaskEvent:
    """Valid `task.completed` message; a None override clears the field."""
    result = pb.TaskEvent(
        event_id=str(uuid4()),
        type=pb.TASK_EVENT_TYPE_COMPLETED,
        task_id=str(uuid4()),
        owner_id=str(uuid4()),
        task_version=2,
        status=pb.TASK_STATUS_COMPLETED,
        occurred_at=CREATED_AT + timedelta(minutes=10),
        created_at=CREATED_AT,
        completed_at=CREATED_AT + timedelta(minutes=10),
    )
    for name, value in overrides.items():
        result.ClearField(name)
        if value is not None:
            result.MergeFrom(pb.TaskEvent(**{name: value}))
    return result
