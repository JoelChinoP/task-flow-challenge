"""Real gRPC server and client over loopback, with an in-memory projection."""

import asyncio
from uuid import uuid4

import grpc
import pytest
from analytics.v1.analytics_pb2 import GetReportRequest
from analytics.v1.analytics_pb2_grpc import AnalyticsServiceStub
from grpc_health.v1.health_pb2 import HealthCheckRequest, HealthCheckResponse
from grpc_health.v1.health_pb2_grpc import HealthStub

from taskflow_worker.adapters.grpc_server import GrpcServer
from taskflow_worker.config import trace_id
from taskflow_worker.domain import Report


class StubProjection:
    def __init__(self, result: Report | Exception) -> None:
        self.result = result

    async def report(self, owner_id) -> Report:
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def call(projection, request):
    async def scenario():
        server = GrpcServer(projection, port=0)
        await server.start()
        try:
            async with grpc.aio.insecure_channel(f"localhost:{server.port}") as channel:
                return await request(channel)
        finally:
            await server.stop()

    return asyncio.run(scenario())


def get_report(result, user_id=None):
    request = GetReportRequest(user_id=str(uuid4()) if user_id is None else user_id)
    return call(
        StubProjection(result),
        lambda channel: AnalyticsServiceStub(channel).GetReport(request, timeout=5),
    )


def test_maps_the_report():
    response = get_report(Report(1, 2, 900.0))

    assert (response.pending_tasks, response.completed_tasks) == (1, 2)
    assert response.average_resolution_seconds == 900
    assert response.generated_at.seconds > 0


def test_reads_the_trace_id_of_the_call():
    class Projection(StubProjection):
        async def report(self, owner_id) -> Report:
            self.trace_id = trace_id.get()
            return await super().report(owner_id)

    projection = Projection(Report(0, 0, None))
    request = GetReportRequest(user_id=str(uuid4()))
    metadata = (("x-request-id", "ab" * 16),)
    call(
        projection,
        lambda channel: AnalyticsServiceStub(channel).GetReport(
            request, timeout=5, metadata=metadata
        ),
    )

    assert projection.trace_id == "ab" * 16


def test_average_is_unset_without_completed_tasks():
    assert not get_report(Report(1, 0, None)).HasField("average_resolution_seconds")


def test_zero_average_is_set():
    assert get_report(Report(0, 1, 0.0)).HasField("average_resolution_seconds")


@pytest.mark.parametrize("user_id", ["", "nope", "urn:uuid:0d7f0f0e-8f0c-4c39-9b1a-2f5a5e6f7a01"])
def test_rejects_a_user_id_that_is_not_a_uuid(user_id):
    with pytest.raises(grpc.aio.AioRpcError) as error:
        get_report(Report(0, 0, None), user_id)

    assert error.value.code() is grpc.StatusCode.INVALID_ARGUMENT


def test_storage_failure_is_unavailable_without_details():
    with pytest.raises(grpc.aio.AioRpcError) as error:
        get_report(OSError("connect to db.internal failed"))

    assert error.value.code() is grpc.StatusCode.UNAVAILABLE
    assert "db.internal" not in error.value.details()


@pytest.mark.parametrize("service", ["", "analytics.v1.AnalyticsService"])
def test_health_is_serving(service):
    response = call(
        StubProjection(Report(0, 0, None)),
        lambda channel: HealthStub(channel).Check(HealthCheckRequest(service=service), timeout=5),
    )

    assert response.status == HealthCheckResponse.SERVING
