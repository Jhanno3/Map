"""Up to 3 distinct routes (FR-005, research.md R1).

The provider's alternatives come first. When fewer than 3 distinct routes come back, the main
route's midpoint is moved sideways by ±15 % of the straight-line distance and requested as a
via point (both sides in parallel). A candidate is kept only if it overlaps every kept route
by less than 80 %.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from trips.domain.errors import NoRoute, ProviderError
from trips.domain.geo import overlap_ratio, perpendicular_offset
from trips.domain.models import GeoPoint, RouteCandidate
from trips.domain.progress import point_at_meters
from trips.services.ports import RoutingProvider

MAX_ROUTES = 3
VIA_OFFSET_RATIO = 0.15
MAX_OVERLAP = 0.8
OVERLAP_TOLERANCE_MILES = 0.5


@dataclass(frozen=True, slots=True)
class PlannedRoutes:
    candidates: tuple[RouteCandidate, ...]
    notice: str | None  # why there are fewer than 3, if so


class RoutePlanner:
    def __init__(self, routing: RoutingProvider) -> None:
        self._routing = routing

    def plan(self, origin: GeoPoint, destination: GeoPoint) -> PlannedRoutes:
        found = self._routing.routes(origin, destination)
        if not found:
            raise NoRoute("No drivable route connects these places.")
        kept: list[RouteCandidate] = []
        self._keep_distinct(kept, found)
        if len(kept) < MAX_ROUTES:
            self._keep_distinct(kept, self._via_candidates(origin, destination, kept[0]))

        notice = None
        if len(kept) < MAX_ROUTES:
            noun = "route was" if len(kept) == 1 else "routes were"
            notice = f"Only {len(kept)} distinct {noun} found between these places."
        return PlannedRoutes(candidates=tuple(kept), notice=notice)

    @staticmethod
    def _keep_distinct(kept: list[RouteCandidate], candidates: list[RouteCandidate]) -> None:
        for candidate in candidates:
            if len(kept) == MAX_ROUTES:
                return
            line = candidate.profile.line
            if all(
                overlap_ratio(line, other.profile.line, OVERLAP_TOLERANCE_MILES) < MAX_OVERLAP
                for other in kept
            ):
                kept.append(candidate)

    def _via_candidates(
        self, origin: GeoPoint, destination: GeoPoint, main: RouteCandidate
    ) -> list[RouteCandidate]:
        middle = point_at_meters(main.profile, main.profile.total_meters / 2)
        straight_middle = GeoPoint(
            (origin.lat + destination.lat) / 2, (origin.lon + destination.lon) / 2
        )
        vias = []
        for ratio in (VIA_OFFSET_RATIO, -VIA_OFFSET_RATIO):
            moved = perpendicular_offset(origin, destination, ratio)
            vias.append(
                GeoPoint(
                    middle.lat + moved.lat - straight_middle.lat,
                    middle.lon + moved.lon - straight_middle.lon,
                )
            )

        def request(via: GeoPoint) -> list[RouteCandidate]:
            try:
                return self._routing.routes(origin, destination, via=via)[:1]
            except (NoRoute, ProviderError):
                return []  # the main route exists; a failed extra candidate is only skipped

        with ThreadPoolExecutor(max_workers=len(vias)) as pool:
            return [route for routes in pool.map(request, vias) for route in routes]
