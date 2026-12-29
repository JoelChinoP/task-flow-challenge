import asyncio
import os
import signal

from taskflow_worker.__main__ import serve
from taskflow_worker.adapters.amqp import EventConsumer
from taskflow_worker.config import Settings

# Nothing listens there: neither the database nor the broker is needed to start or stop.
SETTINGS = Settings("postgresql+asyncpg://localhost:1/none", "amqp://localhost:1/", grpc_port=0)


def test_sigterm_exits_cleanly_with_the_broker_down():
    async def scenario() -> int:
        asyncio.get_running_loop().call_later(0.2, os.kill, os.getpid(), signal.SIGTERM)
        async with asyncio.timeout(5):
            return await serve(SETTINGS)

    assert asyncio.run(scenario()) == 0


def test_exits_with_an_error_when_a_critical_task_dies(monkeypatch):
    async def die(self) -> None:
        raise RuntimeError("bug")

    monkeypatch.setattr(EventConsumer, "run", die)

    assert asyncio.run(serve(SETTINGS)) == 1
