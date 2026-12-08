"""Domain `HeatmapGrid` → `HeatmapResponseDTO` (contracts/api.md), bytes as base64."""

from __future__ import annotations

import base64

from trips.domain.heatmap import VARIABLES, HeatmapGrid
from trips.dtos.responses import HeatmapGridDTO, HeatmapLayerDTO, HeatmapResponseDTO
from trips.mappers.trip_dto_mapper import iso


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def to_heatmap_dto(heatmap: HeatmapGrid) -> HeatmapResponseDTO:
    grid = heatmap.grid
    return HeatmapResponseDTO(
        weather_update_id=heatmap.weather_update_id,
        frames_start=iso(heatmap.frames_start),
        hours=heatmap.hours,
        grid=HeatmapGridDTO(
            west=grid.west,
            south=grid.south,
            east=grid.east,
            north=grid.north,
            rows=grid.rows,
            cols=grid.cols,
            cell_deg=grid.cell_deg,
        ),
        mask=_b64(grid.mask()),
        layers={
            name: HeatmapLayerDTO(
                data=_b64(heatmap.layers[name].data),
                scale=heatmap.layers[name].scale,
                offset=heatmap.layers[name].offset,
            )
            for name in VARIABLES
        },
    )
