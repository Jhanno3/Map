"""The only code that reads and writes trips with the ORM (Constitution VIII).

`DjangoTripRepository` implements `services.ports.TripRepository` (structurally).
"""

from __future__ import annotations

import uuid
from collections import defaultdict

from django.db import transaction
from django.utils import timezone

from trips.domain.errors import TripChanged
from trips.domain.models import Trip
from trips.entities import (
    CheckpointEntity,
    PauseEventEntity,
    RouteOptionEntity,
    TripEntity,
    WeatherUpdateEntity,
)
from trips.mappers.trip_mapper import from_rows, to_rows


class DjangoTripRepository:
    @transaction.atomic
    def save(self, trip: Trip) -> None:
        """Store the trip's whole current state, replacing what was saved before.

        Optimistic concurrency: the write only lands if nobody saved the trip since `trip` was
        read (same `revision`); otherwise `TripChanged`, and nothing is written.
        """
        rows = to_rows(trip)
        trip_id = uuid.UUID(trip.id)
        written = TripEntity.objects.filter(id=trip_id, revision=trip.revision).update(
            **rows.trip_fields, revision=trip.revision + 1, updated_at=timezone.now()
        )
        if not written:
            if TripEntity.objects.filter(id=trip_id).exists():
                raise TripChanged("The trip changed while this request ran; it was not saved.")
            TripEntity.objects.create(id=trip_id, revision=trip.revision + 1, **rows.trip_fields)

        kept = [u.id for u in rows.updates]
        WeatherUpdateEntity.objects.filter(trip_id=trip_id).exclude(id__in=kept).delete()
        existing = {
            str(i)
            for i in WeatherUpdateEntity.objects.filter(trip_id=trip_id).values_list(
                "id", flat=True
            )
        }
        WeatherUpdateEntity.objects.bulk_create(
            [u for u in rows.updates if str(u.id) not in existing]
        )

        RouteOptionEntity.objects.filter(trip_id=trip_id).delete()  # cascades to checkpoints
        RouteOptionEntity.objects.bulk_create(rows.routes)
        CheckpointEntity.objects.bulk_create(rows.checkpoints)

        PauseEventEntity.objects.filter(trip_id=trip_id).delete()
        PauseEventEntity.objects.bulk_create(rows.pauses)

        TripEntity.objects.filter(id=trip_id).update(
            selected_route_id=rows.selected_route_id,
            recommended_route_id=rows.recommended_route_id,
        )

    def get(self, trip_id: str) -> Trip | None:
        try:
            entity = TripEntity.objects.get(id=uuid.UUID(trip_id))
        except (ValueError, TripEntity.DoesNotExist):
            return None
        routes = list(RouteOptionEntity.objects.filter(trip=entity))
        checkpoints: defaultdict[str, list[CheckpointEntity]] = defaultdict(list)
        for row in CheckpointEntity.objects.filter(route__trip=entity):
            checkpoints[str(row.route_id)].append(row)
        return from_rows(
            entity,
            updates=WeatherUpdateEntity.objects.filter(trip=entity),
            routes=routes,
            checkpoints_by_route=dict(checkpoints),
            pauses=PauseEventEntity.objects.filter(trip=entity),
        )
