"""The heatmap area (research.md R6, FR-022): a lat/lon rectangle over the whole region of the trip.

The rectangle is the bounding box of every route plus a margin of 35% of the trip's size
(1° to 3°), so the heatmap shows the weather of the states the trip crosses, not only along
the roads. The grid is aligned to multiples of its cell size, so a nearby re-plan reuses the same
cells (and the weather cache). The cell size grows until the grid has at most `MAX_CELLS` cells.
Cells are indexed row-major with row 0 at the south edge.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass

from trips.domain.errors import DomainError
from trips.domain.models import GeoPoint

# Open-Meteo's free tier counts each location as one call (600 a minute, 5,000 an hour). 200 cells
# plus the checkpoints keep a plan near 300 calls, so two plans a minute still fit.
MAX_CELLS = 200
CELL_SIZES = tuple(round(0.1 + 0.05 * i, 2) for i in range(39))  # 0.1° to 2.0°, 0.05° steps
MARGIN_SHARE = 0.35  # of the trip's larger side (degrees)
MIN_MARGIN_DEG = 1.0
MAX_MARGIN_DEG = 3.0
_MAX_LAT = 85.0


@dataclass(frozen=True, slots=True)
class RegionGrid:
    west: float
    south: float
    cell_deg: float
    rows: int
    cols: int
    cells: tuple[int, ...]  # indexes (row * cols + col) with data, ascending

    @property
    def east(self) -> float:
        return round(self.west + self.cols * self.cell_deg, 6)

    @property
    def north(self) -> float:
        return round(self.south + self.rows * self.cell_deg, 6)

    def center(self, index: int) -> GeoPoint:
        row, col = divmod(index, self.cols)
        return GeoPoint(
            lat=round(self.south + (row + 0.5) * self.cell_deg, 6),
            lon=round(self.west + (col + 0.5) * self.cell_deg, 6),
        )

    def index_of(self, point: GeoPoint) -> int | None:
        """The cell holding `point`, or None outside the grid."""
        row = math.floor((point.lat - self.south) / self.cell_deg)
        col = math.floor((point.lon - self.west) / self.cell_deg)
        if 0 <= row < self.rows and 0 <= col < self.cols:
            return row * self.cols + col
        return None

    def mask(self) -> bytes:
        """Bitset of `rows * cols` bits: bit `k & 7` (least significant first) of byte `k >> 3`."""
        out = bytearray((self.rows * self.cols + 7) // 8)
        for k in self.cells:
            out[k >> 3] |= 1 << (k & 7)
        return bytes(out)

    @classmethod
    def from_mask(
        cls, west: float, south: float, cell_deg: float, rows: int, cols: int, mask: bytes
    ) -> RegionGrid:
        cells = tuple(k for k in range(rows * cols) if mask[k >> 3] >> (k & 7) & 1)
        return cls(west, south, cell_deg, rows, cols, cells)


def margin_deg(span_deg: float) -> float:
    """How far the heatmap reaches past the routes, for a trip whose larger side is `span_deg`."""
    return min(MAX_MARGIN_DEG, max(MIN_MARGIN_DEG, MARGIN_SHARE * span_deg))


def build_region(lines: Sequence[Sequence[GeoPoint]], max_cells: int = MAX_CELLS) -> RegionGrid:
    """The finest aligned grid over the trip's region with at most `max_cells` cells.

    A region too large even for the coarsest size keeps that size and goes over `max_cells`.
    """
    points = [p for line in lines for p in line]
    if not points:
        raise DomainError("A heatmap region needs at least one route point.")
    south, north = min(p.lat for p in points), max(p.lat for p in points)
    west, east = min(p.lon for p in points), max(p.lon for p in points)
    margin = margin_deg(max(north - south, east - west))
    south, north = max(-_MAX_LAT, south - margin), min(_MAX_LAT, north + margin)
    west, east = west - margin, east + margin

    for cell in CELL_SIZES:
        grid_west = math.floor(round(west / cell, 9)) * cell
        grid_south = math.floor(round(south / cell, 9)) * cell
        cols = math.ceil(round((east - grid_west) / cell, 9))
        rows = math.ceil(round((north - grid_south) / cell, 9))
        if rows * cols <= max_cells or cell == CELL_SIZES[-1]:
            return RegionGrid(
                west=round(grid_west, 6),
                south=round(grid_south, 6),
                cell_deg=cell,
                rows=rows,
                cols=cols,
                cells=tuple(range(rows * cols)),
            )
    raise AssertionError("unreachable: the coarsest size always returns")  # pragma: no cover
