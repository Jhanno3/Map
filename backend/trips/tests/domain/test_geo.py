import pytest

from trips.domain.geo import douglas_peucker, haversine_miles, overlap_ratio, perpendicular_offset
from trips.domain.models import GeoPoint

NYC = GeoPoint(40.7128, -74.0060)
LA = GeoPoint(34.0522, -118.2437)
CHICAGO = GeoPoint(41.8781, -87.6298)
DENVER = GeoPoint(39.7392, -104.9903)


@pytest.mark.parametrize(
    ("a", "b", "expected"),
    [(NYC, LA, 2446.0), (CHICAGO, DENVER, 920.0)],
)
def test_haversine_matches_known_city_pairs_within_half_a_percent(
    a: GeoPoint, b: GeoPoint, expected: float
) -> None:
    assert haversine_miles(a, b) == pytest.approx(expected, rel=0.005)


def test_haversine_is_symmetric_and_zero_for_the_same_point() -> None:
    assert haversine_miles(CHICAGO, DENVER) == pytest.approx(haversine_miles(DENVER, CHICAGO))
    assert haversine_miles(DENVER, DENVER) == 0.0


def test_perpendicular_offset_moves_the_midpoint_sideways_by_the_ratio() -> None:
    a, b = GeoPoint(0.0, 0.0), GeoPoint(0.0, 2.0)  # heading east along the equator
    left = perpendicular_offset(a, b, 0.15)
    right = perpendicular_offset(a, b, -0.15)

    assert left.lat > 0 > right.lat  # positive = left of the direction of travel
    midpoint = GeoPoint(0.0, 1.0)
    assert haversine_miles(midpoint, left) == pytest.approx(0.15 * haversine_miles(a, b), rel=0.01)
    # still equidistant from both ends, so it is a true perpendicular move
    assert haversine_miles(a, left) == pytest.approx(haversine_miles(b, left), rel=0.001)


def _line(lat: float, lon_from: float, lon_to: float, steps: int = 20) -> list[GeoPoint]:
    return [GeoPoint(lat, lon_from + (lon_to - lon_from) * i / steps) for i in range(steps + 1)]


def test_overlap_ratio_of_a_line_with_itself_is_one() -> None:
    line = _line(40.0, -100.0, -98.0)
    assert overlap_ratio(line, line, tolerance_miles=0.5) == pytest.approx(1.0)


def test_overlap_ratio_of_lines_far_apart_is_zero() -> None:
    assert overlap_ratio(_line(40.0, -100.0, -98.0), _line(41.0, -100.0, -98.0), 1.0) == 0.0


def test_overlap_ratio_counts_the_shared_share_of_the_first_line() -> None:
    first = _line(40.0, -100.0, -98.0)
    # Sparse vertices: this needs distance to segments, not to vertices.
    second = _line(40.0, -100.0, -99.0, steps=3)
    assert overlap_ratio(first, second, tolerance_miles=0.5) == pytest.approx(0.5, abs=0.06)


def test_overlap_ratio_of_a_degenerate_line_is_zero() -> None:
    assert overlap_ratio([CHICAGO], [CHICAGO], 1.0) == 0.0


def test_douglas_peucker_keeps_endpoints_and_drops_collinear_points() -> None:
    line = _line(40.0, -100.0, -98.0)
    assert douglas_peucker(line, tolerance_miles=0.1) == [0, len(line) - 1]


def test_douglas_peucker_keeps_a_corner_beyond_the_tolerance() -> None:
    line = [
        GeoPoint(40.0, -100.0),
        GeoPoint(40.0, -99.5),
        GeoPoint(40.5, -99.0),
        GeoPoint(40.0, -98.5),
    ]
    kept = douglas_peucker(line, tolerance_miles=1.0)
    assert kept[0] == 0
    assert kept[-1] == 3
    assert 2 in kept


def test_douglas_peucker_returns_short_lines_unchanged() -> None:
    assert douglas_peucker([CHICAGO, DENVER], 1.0) == [0, 1]
    assert douglas_peucker([CHICAGO], 1.0) == [0]


def test_perpendicular_offset_of_a_zero_length_line_is_the_point_itself() -> None:
    assert perpendicular_offset(DENVER, DENVER, 0.15) == DENVER
