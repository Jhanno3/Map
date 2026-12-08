"""T057 · FR-022 / research.md R6: the heatmap covers the region of the trip, ≤ MAX_CELLS cells."""

import math

import pytest

from trips.domain.errors import DomainError
from trips.domain.models import GeoPoint
from trips.domain.region import (
    CELL_SIZES,
    MAX_CELLS,
    MAX_MARGIN_DEG,
    MIN_MARGIN_DEG,
    RegionGrid,
    build_region,
    margin_deg,
)

DALLAS = GeoPoint(32.78, -96.80)
AMARILLO = GeoPoint(35.22, -101.83)
DENVER = GeoPoint(39.74, -104.99)
OKC = GeoPoint(35.47, -97.52)
WICHITA = GeoPoint(37.69, -97.34)
ROUTE_A = [DALLAS, AMARILLO, DENVER]
ROUTE_B = [DALLAS, OKC, WICHITA, DENVER]


def test_the_margin_grows_with_the_trip_between_its_limits() -> None:
    assert margin_deg(0.5) == MIN_MARGIN_DEG
    assert margin_deg(6.0) == pytest.approx(2.1)
    assert margin_deg(40.0) == MAX_MARGIN_DEG


def test_dallas_to_denver_covers_the_states_it_crosses() -> None:
    grid = build_region([ROUTE_A, ROUTE_B])
    assert grid.rows * grid.cols <= MAX_CELLS
    assert len(grid.cells) == grid.rows * grid.cols  # the whole rectangle has data
    # North Texas, Oklahoma, New Mexico and Colorado, around the routes' box.
    for place in (
        GeoPoint(35.08, -106.65),  # Albuquerque, NM
        GeoPoint(36.15, -95.99),  # Tulsa, OK
        GeoPoint(38.83, -104.82),  # Colorado Springs, CO
        GeoPoint(31.0, -100.0),  # central Texas, south of Dallas
        GeoPoint(40.58, -105.08),  # Fort Collins, CO, north of Denver
    ):
        assert grid.index_of(place) is not None, place
    assert grid.index_of(GeoPoint(34.05, -118.24)) is None  # Los Angeles is not in it


def test_the_region_is_the_routes_box_plus_the_margin() -> None:
    grid = build_region([ROUTE_A])
    margin = margin_deg(max(DENVER.lat - DALLAS.lat, DALLAS.lon - DENVER.lon))
    assert grid.south <= DALLAS.lat - margin
    assert grid.north >= DENVER.lat + margin
    assert grid.west <= DENVER.lon - margin
    assert grid.east >= DALLAS.lon + margin
    # aligning to the cell size adds less than one cell on each side
    assert grid.north - grid.south < DENVER.lat - DALLAS.lat + 2 * margin + 2 * grid.cell_deg


def test_the_cell_size_grows_until_the_grid_fits_the_budget() -> None:
    grid = build_region([ROUTE_A, ROUTE_B])
    finer = CELL_SIZES[CELL_SIZES.index(grid.cell_deg) - 1]
    assert grid.cell_deg > CELL_SIZES[0]
    assert build_region([ROUTE_A, ROUTE_B], max_cells=10**6).cell_deg == CELL_SIZES[0]
    finer_grid = build_region([ROUTE_A, ROUTE_B], max_cells=10**6)
    assert finer_grid.rows * finer_grid.cols > MAX_CELLS
    assert finer < grid.cell_deg


def test_a_short_trip_gets_fine_cells_and_the_minimum_margin() -> None:
    grid = build_region([[DALLAS, GeoPoint(32.9, -97.3)]])  # ~30 miles
    assert grid.rows * grid.cols <= MAX_CELLS
    assert grid.cell_deg <= 0.25
    assert grid.south <= DALLAS.lat - MIN_MARGIN_DEG


def test_the_grid_is_aligned_to_its_cell_size() -> None:
    grid = build_region([ROUTE_A])
    for edge in (grid.west, grid.south):
        assert math.isclose(edge / grid.cell_deg, round(edge / grid.cell_deg), abs_tol=1e-6)


def test_coast_to_coast_stays_near_the_budget_with_the_coarsest_cells() -> None:
    coast_to_coast = [GeoPoint(34.05, -118.24), GeoPoint(36.0, -100.0), GeoPoint(40.71, -74.0)]
    grid = build_region([coast_to_coast])
    assert grid.cell_deg == CELL_SIZES[-1]
    assert grid.rows * grid.cols <= MAX_CELLS
    assert all(grid.index_of(p) is not None for p in coast_to_coast)


def test_indexing_is_row_major_from_the_south_west_corner() -> None:
    grid = RegionGrid(west=-100.0, south=30.0, cell_deg=0.5, rows=3, cols=4, cells=(0, 5, 11))
    assert grid.center(0) == GeoPoint(30.25, -99.75)
    assert grid.center(5) == GeoPoint(30.75, -99.25)  # row 1, col 1
    assert grid.center(11) == GeoPoint(31.25, -98.25)  # row 2 (north), col 3 (east)
    assert grid.index_of(GeoPoint(31.4, -98.1)) == 11
    assert grid.index_of(GeoPoint(29.9, -99.0)) is None
    assert (grid.east, grid.north) == (-98.0, 31.5)


def test_the_mask_is_a_least_significant_bit_first_bitset_and_round_trips() -> None:
    grid = RegionGrid(west=-100.0, south=30.0, cell_deg=0.5, rows=3, cols=4, cells=(0, 5, 11))
    mask = grid.mask()
    assert mask == bytes([0b0010_0001, 0b0000_1000])  # bits 0 and 5, then bit 11 → byte 1 bit 3
    assert RegionGrid.from_mask(-100.0, 30.0, 0.5, 3, 4, mask) == grid


def test_no_points_is_an_error() -> None:
    with pytest.raises(DomainError):
        build_region([[]])
