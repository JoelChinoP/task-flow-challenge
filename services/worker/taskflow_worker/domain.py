"""Analytics rules. No I/O and no framework types."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from uuid import UUID


class InvalidEvent(ValueError):
    """The event can never be processed, no matter how often it is retried."""


class TaskStatus(StrEnum):
    PENDING = "PENDING"
    COMPLETED = "COMPLETED"


@dataclass(frozen=True, slots=True)
class TaskEvent:
    """Full snapshot of a task after a change."""

    event_id: UUID
    task_id: UUID
    owner_id: UUID
    version: int
    status: TaskStatus
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None
    deleted_at: datetime | None

    def __post_init__(self) -> None:
        if self.version < 1:
            raise InvalidEvent("task_version must be at least 1")
        if (self.status is TaskStatus.COMPLETED) != (self.completed_at is not None):
            raise InvalidEvent("completed_at must be present only for completed tasks")
        if self.completed_at is not None and self.completed_at < self.created_at:
            raise InvalidEvent("completed_at is before created_at")


@dataclass(frozen=True, slots=True)
class Report:
    pending_tasks: int
    completed_tasks: int
    average_resolution_seconds: float | None


def parse_uuid(value: str) -> UUID:
    """Accepts only the canonical form; UUID() alone also takes braces, URNs and bare hex."""
    parsed = UUID(value)
    if str(parsed) != value.lower():
        raise ValueError("not a canonical UUID")
    return parsed
