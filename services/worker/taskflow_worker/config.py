"""Settings from the environment. Error messages never include the values."""

import json
import logging
import os
import re
import sys
from collections.abc import Mapping
from contextvars import ContextVar
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit


class ConfigError(Exception):
    pass


@dataclass(frozen=True, slots=True)
class Settings:
    database_url: str = field(repr=False)
    amqp_url: str = field(repr=False)
    grpc_port: int

    @classmethod
    def from_env(cls, env: Mapping[str, str] = os.environ) -> Settings:
        return cls(database_url(env), _url(env, "AMQP_URL", "amqp", "amqps"), grpc_port(env))


def database_url(env: Mapping[str, str] = os.environ) -> str:
    return _url(env, "DATABASE_URL", "postgresql+asyncpg")


def grpc_port(env: Mapping[str, str] = os.environ) -> int:
    value = env.get("GRPC_PORT", "50051")
    if not (value.isascii() and value.isdigit() and 1 <= int(value) <= 65535):
        raise ConfigError("GRPC_PORT must be a port number")
    return int(value)


def _url(env: Mapping[str, str], name: str, *schemes: str) -> str:
    value = env.get(name, "").strip()
    path = env.get(f"{name}_FILE")
    if not value and path:
        try:
            value = Path(path).read_text(encoding="utf-8").strip()
        except (OSError, UnicodeDecodeError) as error:
            raise ConfigError(f"{name}_FILE cannot be read") from error
    if not value:
        raise ConfigError(f"{name} or {name}_FILE is required")
    try:
        parts = urlsplit(value)
        valid = parts.scheme in schemes and bool(parts.hostname)
    except ValueError:
        valid = False
    if not valid:
        raise ConfigError(f"{name} must be a URL with scheme {' or '.join(schemes)}")
    return value


# Id of the request behind the event or the call in progress, as the API names it.
trace_id: ContextVar[str | None] = ContextVar("trace_id", default=None)
_TRACE_ID = re.compile(r"[0-9a-f]{32}")


def set_trace_id(value: object) -> None:
    """Tags the logs of the current task. A malformed id is dropped, because it is logged."""
    trace_id.set(value if isinstance(value, str) and _TRACE_ID.fullmatch(value) else None)


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": self.formatTime(record),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "traceId": trace_id.get(),
            "exception": self.formatException(record.exc_info) if record.exc_info else None,
        }
        return json.dumps({key: value for key, value in entry.items() if value is not None})


def configure_logging() -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    logging.basicConfig(level=logging.INFO, handlers=[handler])
    # The consumer reports broker failures itself; these add tracebacks for each one.
    for name in ("aio_pika", "aiormq"):
        logging.getLogger(name).setLevel(logging.CRITICAL)
