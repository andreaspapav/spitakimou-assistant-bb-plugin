#!/bin/sh
# BB stores a copy of this launcher; the implementation and private credentials
# stay in the owner workspace. Exit nonzero for failed reads or mobile delivery.
set -eu
: "${SPITAKIMOU_ROOT:?Set SPITAKIMOU_ROOT to the business-ops directory}"
exec "$SPITAKIMOU_ROOT/.venv/bin/python" "$SPITAKIMOU_ROOT/google_reports.py" weekly --root "$SPITAKIMOU_ROOT"
