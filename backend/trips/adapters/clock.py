"""The real clock. Implements `services.ports.Clock` (structurally)."""

from datetime import UTC, datetime


class SystemClock:
    def now(self) -> datetime:
        return datetime.now(UTC)
