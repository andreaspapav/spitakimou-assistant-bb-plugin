#!/bin/sh
# BB stores a copy of this launcher; the implementation and private credentials stay in the owner
# workspace. Weekly ranking tracker: Search Console sync, alerts, the month's check list and action reviews.
# Exits nonzero when Search Console cannot be read. Alerts appear on the dashboard only.
set -eu
: "${SPITAKIMOU_ROOT:?Set SPITAKIMOU_ROOT to the business-ops directory}"
exec "$SPITAKIMOU_ROOT/.venv/bin/python" "$SPITAKIMOU_ROOT/seo_tracker.py" weekly --root "$SPITAKIMOU_ROOT"
