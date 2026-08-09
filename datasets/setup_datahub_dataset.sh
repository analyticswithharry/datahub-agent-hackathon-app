#!/usr/bin/env bash
set -euo pipefail

# Quick helper for local DataHub demos.
# Usage:
#   ./setup_datahub_dataset.sh healthcare
#   ./setup_datahub_dataset.sh nyc-taxi
#   ./setup_datahub_dataset.sh fiction-retail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <nyc-taxi|healthcare|fiction-retail>"
  exit 1
fi

DATASET="$1"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="$SCRIPT_DIR/$DATASET"

if [[ ! -d "$TARGET_DIR" ]]; then
  echo "Dataset folder not found: $TARGET_DIR"
  exit 1
fi

if [[ ! -f "$TARGET_DIR/ingest.yaml" ]]; then
  echo "Missing ingest.yaml in $TARGET_DIR"
  exit 1
fi

if ! command -v datahub >/dev/null 2>&1; then
  echo "DataHub CLI not found. Install it first."
  exit 1
fi

if ! command -v python >/dev/null 2>&1; then
  echo "python not found in PATH."
  exit 1
fi

pushd "$TARGET_DIR" >/dev/null

echo "[1/3] Ingesting metadata from $DATASET ..."
datahub ingest -c ingest.yaml

echo "[2/3] Adding lineage ..."
python add_lineage.py

echo "[3/3] Adding metadata (tags/terms/owners) ..."
python add_metadata.py

popd >/dev/null

echo "Done. Dataset '$DATASET' is loaded with lineage and metadata."
