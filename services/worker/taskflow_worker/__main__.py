"""Composition root and process lifecycle."""

import asyncio
import logging
import signal
import sys

from taskflow_worker.adapters.amqp import EventConsumer
from taskflow_worker.adapters.grpc_server import GrpcServer
from taskflow_worker.adapters.postgres import PostgresTaskProjection, create_engine
from taskflow_worker.application import ApplyTaskEvent
from taskflow_worker.config import ConfigError, Settings, configure_logging

logger = logging.getLogger("taskflow_worker")


async def serve(settings: Settings) -> int:
    stopping = asyncio.Event()
    loop = asyncio.get_running_loop()
    for signum in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(signum, stopping.set)

    engine = create_engine(settings.database_url)
    projection = PostgresTaskProjection(engine)
    server = GrpcServer(projection, settings.grpc_port)
    consumer = EventConsumer(settings.amqp_url, ApplyTaskEvent(projection, stopping))

    await server.start()
    consuming = asyncio.create_task(consumer.run(), name="consumer")
    serving = asyncio.create_task(server.wait(), name="grpc")
    signalled = asyncio.create_task(stopping.wait(), name="signal")

    done, _ = await asyncio.wait(
        (consuming, serving, signalled), return_when=asyncio.FIRST_COMPLETED
    )
    crashed = signalled not in done
    if crashed:
        for task in done:
            logger.critical("task_died name=%s", task.get_name(), exc_info=task.exception())
    logger.info("shutdown_started")

    stopping.set()
    consuming.cancel()
    await asyncio.gather(consuming, return_exceptions=True)
    await server.stop()
    await asyncio.gather(serving, signalled, return_exceptions=True)
    await engine.dispose()
    logger.info("shutdown_finished")
    return 1 if crashed else 0


def main() -> int:
    configure_logging()
    try:
        settings = Settings.from_env()
    except ConfigError as error:
        logger.critical("invalid_configuration reason=%r", str(error))
        return 1
    return asyncio.run(serve(settings))


if __name__ == "__main__":
    sys.exit(main())
