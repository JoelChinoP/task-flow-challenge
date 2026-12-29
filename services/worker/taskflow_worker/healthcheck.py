"""Exits 0 when the local gRPC server reports SERVING, 1 otherwise."""

import sys

import grpc
from grpc_health.v1.health_pb2 import HealthCheckRequest, HealthCheckResponse
from grpc_health.v1.health_pb2_grpc import HealthStub

from taskflow_worker.config import ConfigError, grpc_port


def main() -> int:
    try:
        with grpc.insecure_channel(f"localhost:{grpc_port()}") as channel:
            response = HealthStub(channel).Check(HealthCheckRequest(), timeout=2)
    except (ConfigError, grpc.RpcError) as error:
        print(f"unhealthy: {type(error).__name__}", file=sys.stderr)
        return 1
    return 0 if response.status == HealthCheckResponse.SERVING else 1


if __name__ == "__main__":
    sys.exit(main())
