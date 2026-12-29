#!/usr/bin/env bash
# Generates the gRPC and event code from contracts/proto into generated/ (never committed).
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
proto_root=../../contracts/proto

rm -rf generated
mkdir generated
uv run --frozen python -m grpc_tools.protoc \
  --proto_path="$proto_root" \
  --python_out=generated \
  --grpc_python_out=generated \
  "$proto_root/analytics/v1/analytics.proto" \
  "$proto_root/events/v1/task_event.proto"
# Events only travel over AMQP, so their gRPC module is empty.
rm generated/events/v1/task_event_pb2_grpc.py
