"""Checkpoint sampling (FR-006 to FR-009). Checkpoints are weather-sampling points, not stops."""

from __future__ import annotations

from trips.domain.models import METERS_PER_MILE, Checkpoint, GeoPoint, ProgressProfile, Schedule
from trips.domain.progress import point_at_meters, time_at_meters

_SAME_MILE = 1e-6


def choose_interval(shortest_route_miles: float) -> int:
    """Interval in miles, from the shortest route so all 3 routes compare fairly (FR-006)."""
    if shortest_route_miles < 300:
        return 10
    if shortest_route_miles <= 1000:
        return 25
    return 50


def sample_points(profile: ProgressProfile, interval_miles: int) -> list[tuple[float, GeoPoint]]:
    """(mile, point) at the origin, every `interval_miles`, and the destination (FR-007)."""
    total = profile.total_miles
    miles = [0.0]
    mark = float(interval_miles)
    while mark < total - _SAME_MILE:
        miles.append(mark)
        mark += interval_miles
    if total > _SAME_MILE:
        miles.append(total)
    return [(mile, point_at_meters(profile, mile * METERS_PER_MILE)) for mile in miles]


def build_checkpoints(
    profile: ProgressProfile, interval_miles: int, schedule: Schedule
) -> tuple[Checkpoint, ...]:
    """Checkpoints with their ETA from the schedule (FR-008), before weather is attached."""
    return tuple(
        Checkpoint(
            index=index,
            mile=mile,
            point=point,
            eta=time_at_meters(schedule, mile * METERS_PER_MILE),
        )
        for index, (mile, point) in enumerate(sample_points(profile, interval_miles))
    )
