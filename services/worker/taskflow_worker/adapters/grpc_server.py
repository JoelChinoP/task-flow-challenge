"""gRPC entry point: reports and health."""

import asyncio
import logging
from datetime import UTC, datetime

import grpc
from analytics.v1 import analytics_pb2, analytics_pb2_grpc
from grpc_health.v1 import health_pb2_grpc
from grpc_health.v1.health import aio as health_aio
from grpc_health.v1.health_pb2 import HealthCheckResponse

from taskflow_worker.application import TaskProjection
from taskflow_worker.config import set_trace_id
from taskflow_worker.domain import parse_uuid

logger = logging.getLogger(__name__)

SERVICE_NAME = analytics_pb2.DESCRIPTOR.services_by_name["AnalyticsService"].full_name
STOP_GRACE = 2
# Below the 2 s deadline of the API, so it gets UNAVAILABLE instead of an expired call.
REPORT_TIMEOUT = 1.5


class AnalyticsService(analytics_pb2_grpc.AnalyticsServiceServicer):
    def __init__(self, projection: TaskProjection) -> None:
        self._projection = projection

    async def GetReport(self, request, context):
        set_trace_id(dict(context.invocation_metadata()).get("x-request-id"))
        try:
            owner_id = parse_uuid(request.user_id)
        except ValueError:
            await context.abort(grpc.StatusCode.INVALID_ARGUMENT, "user_id must be a UUID")

        try:
            async with asyncio.timeout(REPORT_TIMEOUT):
                report = await self._projection.report(owner_id)
        # Left unhandled, gRPC would send the exception text to the caller.
        except Exception:
            logger.exception("report_failed")
            await context.abort(grpc.StatusCode.UNAVAILABLE, "report is temporarily unavailable")

        response = analytics_pb2.GetReportResponse(
            pending_tasks=report.pending_tasks,
            completed_tasks=report.completed_tasks,
            average_resolution_seconds=report.average_resolution_seconds,
        )
        response.generated_at.FromDatetime(datetime.now(UTC))
        logger.info("report_served")
        return response


class GrpcServer:
    def __init__(self, projection: TaskProjection, port: int) -> None:
        self._server = grpc.aio.server()
        self._health = health_aio.HealthServicer()
        analytics_pb2_grpc.add_AnalyticsServiceServicer_to_server(
            AnalyticsService(projection), self._server
        )
        health_pb2_grpc.add_HealthServicer_to_server(self._health, self._server)
        self.port = self._server.add_insecure_port(f"[::]:{port}")

    async def start(self) -> None:
        await self._server.start()
        # Reports are served from PostgreSQL, so health does not depend on the broker.
        for service in ("", SERVICE_NAME):
            await self._health.set(service, HealthCheckResponse.SERVING)
        logger.info("grpc_started port=%d", self.port)

    async def wait(self) -> None:
        await self._server.wait_for_termination()

    async def stop(self) -> None:
        await self._health.enter_graceful_shutdown()
        await self._server.stop(STOP_GRACE)
        logger.info("grpc_stopped")
