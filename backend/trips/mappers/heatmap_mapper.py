"""HeatmapGridEntity ↔ domain `HeatmapGrid` (data-model.md §2). Called by repositories only."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from trips.domain.heatmap import VARIABLES, HeatmapGrid, HeatmapLayer
from trips.domain.region import RegionGrid
from trips.entities import HeatmapGridEntity


def to_entity(heatmap: HeatmapGrid) -> HeatmapGridEntity:
    grid = heatmap.grid
    meta: dict[str, Any] = {
        "west": grid.west,
        "south": grid.south,
        "cell_deg": grid.cell_deg,
        "rows": grid.rows,
        "cols": grid.cols,
        "frames_start": heatmap.frames_start.isoformat(),
        "hours": heatmap.hours,
        "scales": {name: heatmap.layers[name].scale for name in VARIABLES},
        "offsets": {name: heatmap.layers[name].offset for name in VARIABLES},
    }
    return HeatmapGridEntity(
        weather_update_id=uuid.UUID(heatmap.weather_update_id),
        meta=meta,
        mask=grid.mask(),
        **{name: heatmap.layers[name].data for name in VARIABLES},
    )


def from_entity(entity: HeatmapGridEntity) -> HeatmapGrid:
    meta = entity.meta
    grid = RegionGrid.from_mask(
        meta["west"],
        meta["south"],
        meta["cell_deg"],
        meta["rows"],
        meta["cols"],
        bytes(entity.mask),
    )
    return HeatmapGrid(
        weather_update_id=str(entity.weather_update_id),
        frames_start=datetime.fromisoformat(meta["frames_start"]),
        hours=meta["hours"],
        grid=grid,
        layers={
            name: HeatmapLayer(
                data=bytes(getattr(entity, name)),
                scale=meta["scales"][name],
                offset=meta["offsets"][name],
            )
            for name in VARIABLES
        },
    )
