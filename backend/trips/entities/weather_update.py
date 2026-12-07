"""`trips_weather_update`: one forecast refresh (data-model.md §2). Database schema only."""

import uuid

from django.db import models


class WeatherUpdateEntity(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    trip = models.ForeignKey(
        "trips.TripEntity", on_delete=models.CASCADE, related_name="weather_updates"
    )
    issued_at = models.DateTimeField()
    horizon_end = models.DateTimeField()  # issued_at + 48 h
    reason = models.CharField(max_length=10)  # plan / start / resume / hourly / check

    class Meta:
        db_table = "trips_weather_update"
        ordering = ["issued_at"]
        indexes = [models.Index(fields=["trip", "issued_at"], name="weather_update_trip_time")]

    def __str__(self) -> str:
        return f"{self.reason} update at {self.issued_at:%Y-%m-%d %H:%M}"
