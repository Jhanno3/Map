"""Where the truck is over time (research.md R5, FR-008, FR-025c, FR-031).

The same functions exist in TypeScript (`frontend/src/lib/progress.ts`). Both are tested against
`trips/tests/fixtures/progress_cases.json` so they cannot drift apart.
"""

from __future__ import annotations

from bisect import bisect_left, bisect_right
from collections.abc import Iterable, Sequence
from datetime import datetime, timedelta

from trips.domain.errors import DomainError
from trips.domain.geo import douglas_peucker, nearest_on_line
from trips.domain.models import GeoPoint, Knot, PauseWindow, ProgressProfile, Schedule


def _fraction(value: float, low: float, high: float) -> float:
    return 0.0 if high == low else (value - low) / (high - low)


def meters_at_time(schedule: Schedule, at: datetime) -> float:
    """Expected meters along the route at `at`, clamped to the schedule's start and end."""
    knots = schedule.knots
    if at <= knots[0].at:
        return knots[0].meters
    if at >= knots[-1].at:
        return knots[-1].meters
    i = bisect_right([k.at for k in knots], at)
    a, b = knots[i - 1], knots[i]
    span = (b.at - a.at).total_seconds()
    return a.meters + _fraction((at - a.at).total_seconds(), 0.0, span) * (b.meters - a.meters)


def time_at_meters(schedule: Schedule, meters: float) -> datetime:
    """The first time the truck reaches `meters` (its arrival, if it pauses there), clamped."""
    knots = schedule.knots
    i = bisect_left([k.meters for k in knots], meters)
    if i == 0:
        return knots[0].at
    if i == len(knots):
        return knots[-1].at
    a, b = knots[i - 1], knots[i]
    return a.at + (b.at - a.at) * _fraction(meters, a.meters, b.meters)


def _profile_index(profile: ProgressProfile, meters: float) -> int | None:
    """Index of the profile point ending the stretch that contains `meters`; None when clamped."""
    i = bisect_left(profile.cum_meters, meters)
    return None if i == 0 or i == len(profile.cum_meters) else i


def seconds_at_meters(profile: ProgressProfile, meters: float) -> float:
    """Provider driving seconds from the route start to `meters`."""
    i = _profile_index(profile, meters)
    if i is None:
        return 0.0 if meters <= 0 else profile.total_seconds
    s, m = profile.cum_seconds, profile.cum_meters
    return s[i - 1] + _fraction(meters, m[i - 1], m[i]) * (s[i] - s[i - 1])


def point_at_meters(profile: ProgressProfile, meters: float) -> GeoPoint:
    """The coordinate `meters` along the route line."""
    i = _profile_index(profile, meters)
    if i is None:
        return profile.line[0] if meters <= 0 else profile.line[-1]
    a, b = profile.line[i - 1], profile.line[i]
    k = _fraction(meters, profile.cum_meters[i - 1], profile.cum_meters[i])
    return GeoPoint(lat=a.lat + k * (b.lat - a.lat), lon=a.lon + k * (b.lon - a.lon))


def build_schedule(
    profile: ProgressProfile,
    start_at: datetime,
    pauses: Iterable[PauseWindow],
    from_meters: float = 0.0,
) -> Schedule:
    """Drive the profile from `from_meters`, starting at `start_at`, with each pause as a flat part.

    A pause that began before `start_at` only counts from `start_at`.
    A pause at or after arrival changes nothing.
    """
    from_meters = min(max(from_meters, 0.0), profile.total_meters)
    offset = seconds_at_meters(profile, from_meters)
    knots = [Knot(start_at, from_meters)] + [
        Knot(start_at + timedelta(seconds=s - offset), m)
        for s, m in zip(profile.cum_seconds, profile.cum_meters, strict=True)
        if m > from_meters
    ]
    for pause in sorted(pauses, key=lambda p: p.start):
        knots = _insert_pause(knots, pause)
    return Schedule(tuple(knots))


def _insert_pause(knots: Sequence[Knot], pause: PauseWindow) -> list[Knot]:
    start = max(pause.start, knots[0].at)
    if pause.end <= start or start >= knots[-1].at:
        return list(knots)
    held = meters_at_time(Schedule(tuple(knots)), start)
    shift = pause.end - start
    before = [k for k in knots if k.at < start]
    after = [Knot(k.at + shift, k.meters) for k in knots if k.at > start]
    return [*before, Knot(start, held), Knot(pause.end, held), *after]


def thin_profile(profile: ProgressProfile, max_points: int = 1500) -> ProgressProfile:
    """At most `max_points` points, picked by Douglas-Peucker on the line (research.md R5).

    A linear pre-pass first drops points closer together than a small share of the route length,
    so Douglas-Peucker never runs on tens of thousands of points. The ends are always kept,
    so total meters and seconds do not change.
    """
    if len(profile.line) <= max_points:
        return profile
    gap = profile.total_meters / (4 * max_points)
    spaced = [0]
    for i in range(1, len(profile.cum_meters) - 1):
        if profile.cum_meters[i] - profile.cum_meters[spaced[-1]] >= gap:
            spaced.append(i)
    spaced.append(len(profile.cum_meters) - 1)

    line = [profile.line[i] for i in spaced]
    tolerance = 0.01  # miles; doubled until the line is short enough
    keep = douglas_peucker(line, tolerance)
    while len(keep) > max_points:
        tolerance *= 2
        keep = douglas_peucker(line, tolerance)
    chosen = [spaced[i] for i in keep]
    return ProgressProfile(
        cum_seconds=tuple(profile.cum_seconds[i] for i in chosen),
        cum_meters=tuple(profile.cum_meters[i] for i in chosen),
        line=tuple(profile.line[i] for i in chosen),
    )


def meters_near(profile: ProgressProfile, point: GeoPoint) -> tuple[float, float]:
    """Where a position sits along the route: (meters from the start, miles off the line)."""
    i, t, off = nearest_on_line(profile.line, point)
    m = profile.cum_meters
    return m[i] + t * (m[i + 1] - m[i]), off


def continue_schedule(
    previous: Schedule,
    profile: ProgressProfile,
    stopped_at: datetime,
    meters: float,
    resume_at: datetime,
) -> Schedule:
    """The trip as it went until the truck stopped at `meters`, held until `resume_at`, then the
    rest of `profile` driven from there (FR-031). History keeps its own times, so the timeline still
    shows where the truck was expected before the stop.
    """
    if resume_at < stopped_at:
        raise DomainError("A trip cannot resume before it stopped.")
    meters = min(max(meters, 0.0), profile.total_meters)
    history = [k for k in previous.knots if k.at < stopped_at and k.meters < meters]
    held = [Knot(stopped_at, meters)] if stopped_at < resume_at else []
    rest = build_schedule(profile, resume_at, [], from_meters=meters)
    return Schedule((*history, *held, *rest.knots))


def splice_profile(
    base: ProgressProfile, at_meters: float, branch: ProgressProfile
) -> ProgressProfile:
    """`base` up to `at_meters`, then `branch` (which starts there): one origin-to-destination
    profile, so an alternative offered mid-trip keeps the road already driven (FR-032).
    """
    if at_meters <= 0:
        return branch
    at_meters = min(at_meters, base.total_meters)
    head = [i for i, m in enumerate(base.cum_meters) if m < at_meters]
    cut_seconds = seconds_at_meters(base, at_meters)
    return ProgressProfile(
        cum_seconds=(
            *(base.cum_seconds[i] for i in head),
            cut_seconds,
            *(cut_seconds + s for s in branch.cum_seconds[1:]),
        ),
        cum_meters=(
            *(base.cum_meters[i] for i in head),
            at_meters,
            *(at_meters + m for m in branch.cum_meters[1:]),
        ),
        line=(
            *(base.line[i] for i in head),
            point_at_meters(base, at_meters),
            *branch.line[1:],
        ),
    )
