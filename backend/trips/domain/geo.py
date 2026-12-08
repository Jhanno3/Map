"""Geometry helpers (research.md R1, R5). Pure math on lat/lon points.

Ground distances use the haversine formula. Shape operations (offset, overlap, simplification)
work in a local flat projection in miles, which is accurate enough at route scale.
"""

from __future__ import annotations

import itertools
import math
from collections import defaultdict
from collections.abc import Sequence

from trips.domain.models import GeoPoint

EARTH_RADIUS_MILES = 3958.8
_MILES_PER_DEG_LAT = EARTH_RADIUS_MILES * math.pi / 180

type _XY = tuple[float, float]


def haversine_miles(a: GeoPoint, b: GeoPoint) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a.lat, a.lon, b.lat, b.lon))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_MILES * math.asin(min(1.0, math.sqrt(h)))


class _Plane:
    """Equirectangular projection around a reference latitude, in miles."""

    def __init__(self, ref_lat: float) -> None:
        self._x_scale = _MILES_PER_DEG_LAT * math.cos(math.radians(ref_lat))

    def to_xy(self, p: GeoPoint) -> _XY:
        return p.lon * self._x_scale, p.lat * _MILES_PER_DEG_LAT

    def to_point(self, xy: _XY) -> GeoPoint:
        return GeoPoint(lat=xy[1] / _MILES_PER_DEG_LAT, lon=xy[0] / self._x_scale)

    @classmethod
    def around(cls, *lines: Sequence[GeoPoint]) -> _Plane:
        lats = [p.lat for line in lines for p in line]
        return cls(sum(lats) / len(lats) if lats else 0.0)


def _segment_distance(p: _XY, a: _XY, b: _XY) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    length_sq = dx * dx + dy * dy
    t = (
        0.0
        if length_sq == 0
        else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length_sq))
    )
    return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))


def nearest_on_line(line: Sequence[GeoPoint], point: GeoPoint) -> tuple[int, float, float]:
    """The closest place on `line` to `point`: (segment start index, 0..1 along it, miles away)."""
    if len(line) < 2:
        raise ValueError("A line needs at least 2 points.")
    plane = _Plane(point.lat)
    p = plane.to_xy(point)
    best = (0, 0.0, math.inf)
    for i, (a_pt, b_pt) in enumerate(itertools.pairwise(line)):
        a, b = plane.to_xy(a_pt), plane.to_xy(b_pt)
        dx, dy = b[0] - a[0], b[1] - a[1]
        length_sq = dx * dx + dy * dy
        t = (
            0.0
            if length_sq == 0
            else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length_sq))
        )
        d = math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
        if d < best[2]:
            best = (i, t, d)
    return best


def perpendicular_offset(a: GeoPoint, b: GeoPoint, ratio: float) -> GeoPoint:
    """The midpoint of a→b moved sideways by `ratio` times the straight-line distance.

    Positive moves left of the direction of travel, negative right (R1 via-point fallback).
    """
    plane = _Plane.around([a, b])
    (ax, ay), (bx, by) = plane.to_xy(a), plane.to_xy(b)
    dx, dy = bx - ax, by - ay
    length = math.hypot(dx, dy)
    if length == 0:
        return a
    shift = ratio * haversine_miles(a, b)
    nx, ny = -dy / length, dx / length
    return plane.to_point(((ax + bx) / 2 + nx * shift, (ay + by) / 2 + ny * shift))


def overlap_ratio(
    line: Sequence[GeoPoint], other: Sequence[GeoPoint], tolerance_miles: float
) -> float:
    """The share of `line`'s length that runs within `tolerance_miles` of `other` (0..1)."""
    if len(line) < 2 or not other:
        return 0.0
    plane = _Plane.around(line, other)
    xy_other = [plane.to_xy(p) for p in other]
    segments = list(itertools.pairwise(xy_other)) or [(xy_other[0], xy_other[0])]

    # Bucket every segment of `other` into each grid cell its tolerance-expanded box touches.
    # A segment within tolerance of a query point is then always in that point's cell.
    cell = max(tolerance_miles, 2.0)
    grid: defaultdict[tuple[int, int], list[int]] = defaultdict(list)
    for index, (a, b) in enumerate(segments):
        x0 = math.floor((min(a[0], b[0]) - tolerance_miles) / cell)
        x1 = math.floor((max(a[0], b[0]) + tolerance_miles) / cell)
        y0 = math.floor((min(a[1], b[1]) - tolerance_miles) / cell)
        y1 = math.floor((max(a[1], b[1]) + tolerance_miles) / cell)
        for gx in range(x0, x1 + 1):
            for gy in range(y0, y1 + 1):
                grid[(gx, gy)].append(index)

    xy_line = [plane.to_xy(p) for p in line]
    total = shared = 0.0
    for a, b in itertools.pairwise(xy_line):
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        nearby = grid.get((math.floor(mid[0] / cell), math.floor(mid[1] / cell)), [])
        if any(_segment_distance(mid, *segments[i]) <= tolerance_miles for i in nearby):
            shared += length
        total += length
    return shared / total if total > 0 else 0.0


def douglas_peucker(points: Sequence[GeoPoint], tolerance_miles: float) -> list[int]:
    """Indices kept by Douglas-Peucker simplification; both endpoints are always kept."""
    if len(points) <= 2:
        return list(range(len(points)))
    plane = _Plane.around(points)
    xy = [plane.to_xy(p) for p in points]
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        farthest, distance = -1, tolerance_miles
        for i in range(start + 1, end):
            d = _segment_distance(xy[i], xy[start], xy[end])
            if d > distance:
                farthest, distance = i, d
        if farthest != -1:
            keep.add(farthest)
            stack.extend(((start, farthest), (farthest, end)))
    return sorted(keep)
