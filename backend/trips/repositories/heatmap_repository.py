"""Heatmap grids with the ORM. Implements `services.ports.HeatmapRepository` (structurally).

Kept apart from the trip repository so reading a trip never loads the heatmap bytes.
"""

from __future__ import annotations

import uuid

from trips.domain.heatmap import HeatmapGrid
from trips.entities import HeatmapGridEntity
from trips.mappers.heatmap_mapper import from_entity, to_entity


def _uuid(value: str) -> uuid.UUID | None:
    try:
        return uuid.UUID(value)
    except ValueError:
        return None


class DjangoHeatmapRepository:
    def save(self, heatmap: HeatmapGrid) -> None:
        to_entity(heatmap).save()  # the primary key is the update's id: saving again replaces it

    def get(self, trip_id: str, update_id: str | None = None) -> HeatmapGrid | None:
        trip = _uuid(trip_id)
        if trip is None:
            return None
        rows = HeatmapGridEntity.objects.filter(weather_update__trip_id=trip)
        if update_id is not None:
            update = _uuid(update_id)
            if update is None:
                return None
            rows = rows.filter(weather_update_id=update)
        entity = rows.order_by("-weather_update__issued_at").first()
        return from_entity(entity) if entity else None
