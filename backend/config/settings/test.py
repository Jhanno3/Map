"""Test settings: SQLite unless DATABASE_URL is set (CI uses PostgreSQL), local-memory cache."""

from .base import *  # noqa: F403
from .base import env

DATABASES = {"default": env.db("DATABASE_URL", default="sqlite://:memory:")}
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
MAPBOX_TOKEN = "test-token"
