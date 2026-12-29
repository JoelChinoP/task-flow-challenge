"""Settings from the environment. Error messages never include the values."""

import logging
import os
import sys
from collections.abc import Mapping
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


def configure_logging() -> None:
    logging.basicConfig(
        stream=sys.stdout,
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    # The consumer reports broker failures itself; these add tracebacks for each one.
    for name in ("aio_pika", "aiormq"):
        logging.getLogger(name).setLevel(logging.CRITICAL)
