#!/bin/bash
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/.."
./scripts/bootstrap.sh
./scripts/daemon.sh &
sleep 1
./scripts/swift-open.sh
