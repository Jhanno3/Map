"""Auto-pause / auto-resume detection (research.md R8, FR-029, FR-030).

The trip keeps one anchor: where the truck was last seen to settle, and since when. A position
within 1 mile keeps the anchor (GPS jitter never resets the clock); a position farther away moves
it. Staying more than 60 minutes auto-pauses from the anchor time; moving away while auto-paused
auto-resumes.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from trips.domain.geo import haversine_miles
from trips.domain.models import GeoPoint, StationaryAnchor

STAY_RADIUS_MILES = 1.0
STAY_LIMIT = timedelta(minutes=60)


@dataclass(frozen=True, slots=True)
class AutoPause:
    started_at: datetime  # the anchor time: the truck stopped then, not when it was noticed
    point: GeoPoint


@dataclass(frozen=True, slots=True)
class AutoResume:
    at: datetime
    point: GeoPoint


def observe(
    anchor: StationaryAnchor | None,
    point: GeoPoint,
    at: datetime,
    *,
    auto_paused: bool = False,
) -> tuple[StationaryAnchor, AutoPause | AutoResume | None]:
    """The new anchor and what the position means, if anything."""
    if anchor is None:
        return StationaryAnchor(point, at), None
    if haversine_miles(anchor.point, point) > STAY_RADIUS_MILES:
        moved = StationaryAnchor(point, at)
        return moved, AutoResume(at=at, point=point) if auto_paused else None
    if not auto_paused and at - anchor.since > STAY_LIMIT:
        return anchor, AutoPause(started_at=anchor.since, point=anchor.point)
    return anchor, None
