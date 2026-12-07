"""RoutePlanner (T034): 3 distinct routes, the via-point fallback (R1), the "fewer" notice."""

import pytest

from trips.domain.errors import NoRoute, ProviderError
from trips.domain.models import GeoPoint, RouteCandidate
from trips.services.route_planner import RoutePlanner
from trips.tests.factories import DALLAS, DENVER
from trips.tests.services.fakes import FakeRouting, candidate


def plan(routing: FakeRouting) -> tuple[list[RouteCandidate], str | None]:
    planned = RoutePlanner(routing).plan(DALLAS.point, DENVER.point)
    return list(planned.candidates), planned.notice


def test_three_provider_routes_are_used_as_they_are() -> None:
    routes = [candidate(0.0), candidate(1.5), candidate(-1.5)]
    routing = FakeRouting(main=routes)

    found, notice = plan(routing)

    assert found == routes
    assert notice is None
    assert routing.via_calls == []


def test_more_than_three_are_cut_to_three() -> None:
    routes = [candidate(0.0), candidate(1.5), candidate(-1.5), candidate(3.0)]
    assert plan(FakeRouting(main=routes))[0] == routes[:3]


def test_one_route_is_completed_with_via_points_on_both_sides() -> None:
    routing = FakeRouting(main=[candidate(0.0)])

    found, notice = plan(routing)

    assert len(found) == 3
    assert notice is None
    assert len(routing.via_calls) == 2
    middle_lat = (DALLAS.point.lat + DENVER.point.lat) / 2
    north, south = sorted(routing.via_calls, key=lambda p: -p.lat)
    assert north.lat > middle_lat > south.lat  # one via point each side of the route


def test_an_alternative_overlapping_a_kept_route_is_dropped() -> None:
    main = candidate(0.0)
    copy = candidate(0.0, miles=641.0)  # same road, a tiny bit longer
    routing = FakeRouting(main=[main, copy])

    found, _ = plan(routing)

    assert copy not in found
    assert found[0] == main
    assert len(found) == 3  # both via points were needed


def test_fewer_than_three_distinct_routes_come_with_a_notice() -> None:
    main = candidate(0.0)
    routing = FakeRouting(main=[main], via_routes=lambda via: [candidate(0.0, miles=650.0)])

    found, notice = plan(routing)

    assert found == [main]
    assert notice == "Only 1 distinct route was found between these places."


def test_a_failing_via_request_is_skipped() -> None:
    def via_routes(via: GeoPoint) -> list[RouteCandidate]:
        if via.lat > 36.3:
            raise ProviderError("routing", "down")
        return [candidate(-1.5)]

    found, notice = plan(FakeRouting(main=[candidate(0.0)], via_routes=via_routes))

    assert len(found) == 2
    assert notice == "Only 2 distinct routes were found between these places."


def test_a_via_request_with_no_route_is_skipped() -> None:
    def via_routes(via: GeoPoint) -> list[RouteCandidate]:
        raise NoRoute("none")

    found, _ = plan(FakeRouting(main=[candidate(0.0)], via_routes=via_routes))
    assert len(found) == 1


@pytest.mark.parametrize("error", [NoRoute("none"), ProviderError("routing", "down")])
def test_a_failing_main_request_is_raised(error: Exception) -> None:
    class Broken(FakeRouting):
        def routes(
            self, origin: GeoPoint, destination: GeoPoint, via: GeoPoint | None = None
        ) -> list[RouteCandidate]:
            raise error

    with pytest.raises(type(error)):
        plan(Broken(main=[]))


def test_no_route_at_all_is_no_route() -> None:
    with pytest.raises(NoRoute):
        plan(FakeRouting(main=[]))
