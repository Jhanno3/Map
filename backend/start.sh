#!/bin/sh
# Container start (Render): bring the database up to date, then serve.
# Render's free plan has no pre-deploy step, so migrations run here; they are idempotent.
set -eu

python manage.py migrate --noinput
python manage.py createcachetable  # provider responses are cached in the database (R10)

# Planning a trip calls the providers for several seconds, hence threads and a long timeout.
exec gunicorn config.wsgi \
    --bind "0.0.0.0:${PORT}" \
    --workers "${WEB_CONCURRENCY:-2}" \
    --threads 4 \
    --timeout 120 \
    --access-logfile -
