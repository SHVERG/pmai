#!/bin/sh
set -e

# Демо-данные создаются только при явном включении и идемпотентны.
if [ "${SEED_DEMO_DATA:-false}" = "true" ]; then
    python -m app.seed
fi

exec uvicorn app.main:app --host 0.0.0.0 --port 8000
