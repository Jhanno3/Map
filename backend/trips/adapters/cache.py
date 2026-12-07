"""Provider response cache on Django's cache (the database cache in dev/prod, research.md R10)."""

from __future__ import annotations

import hashlib
from collections.abc import Iterable, Mapping
from typing import Any

from django.core.cache import cache


class ProviderCache:
    """Namespaced get/set. Keys are hashed, so any text (spaces, accents) is a safe key."""

    def __init__(self, prefix: str, ttl_seconds: int) -> None:
        self._prefix = prefix
        self._ttl = ttl_seconds

    def _key(self, key: str) -> str:
        return f"{self._prefix}:{hashlib.sha256(key.encode()).hexdigest()}"

    def get(self, key: str) -> Any | None:
        return cache.get(self._key(key))

    def set(self, key: str, value: Any) -> None:
        cache.set(self._key(key), value, self._ttl)

    def get_many(self, keys: Iterable[str]) -> dict[str, Any]:
        wanted = {self._key(k): k for k in keys}
        found = cache.get_many(list(wanted))
        return {wanted[hashed]: value for hashed, value in found.items()}

    def set_many(self, values: Mapping[str, Any]) -> None:
        cache.set_many({self._key(k): v for k, v in values.items()}, self._ttl)
