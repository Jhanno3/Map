"""Test settings: in-memory SQLite unless TEST_DATABASE_URL is set (CI uses PostgreSQL).

Tests never use DATABASE_URL, so a developer's `.env` (pointing at the dev database) cannot
leak into the test run.
"""

from .base import *  # noqa: F403
from .base import env

DATABASES = {"default": env.db("TEST_DATABASE_URL", default="sqlite://:memory:")}
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
MAPBOX_TOKEN = "test-token"
