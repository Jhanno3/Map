"""`trips_pause_event`: a manual or automatic pause (data-model.md §2). Database schema only."""

import uuid

from django.db import models


class PauseEventEntity(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    trip = models.ForeignKey("trips.TripEntity", on_delete=models.CASCADE, related_name="pauses")
    started_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True)  # null = still paused
    lat = models.FloatField()
    lon = models.FloatField()
    trigger = models.CharField(max_length=6)  # manual / auto

    class Meta:
        db_table = "trips_pause_event"
        ordering = ["started_at"]

    def __str__(self) -> str:
        return f"{self.trigger} pause from {self.started_at:%Y-%m-%d %H:%M}"
