"""`trips_route_option`: one evaluated route of a trip (data-model.md §2). Database schema only."""

import uuid

from django.db import models


class RouteOptionEntity(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    trip = models.ForeignKey("trips.TripEntity", on_delete=models.CASCADE, related_name="routes")
    generation = models.SmallIntegerField(default=0)
    position = models.SmallIntegerField(default=0)  # order inside its generation
    # True = an alternative offered at a resume and not chosen (yet); False = one of the trip's
    # routes (the initial ones, and any alternative the driver switched to).
    offered = models.BooleanField(default=False)
    label = models.CharField(max_length=120)
    geometry = models.TextField()  # polyline6
    profile = models.JSONField()  # {cum_seconds: [], cum_meters: [], line: [[lat, lon], ...]}
    interval_miles = models.SmallIntegerField()
    total_miles = models.FloatField()
    travel_seconds = models.FloatField()
    severe_miles = models.FloatField()
    high_miles = models.FloatField()
    no_travel_miles = models.FloatField()
    unknown_miles = models.FloatField()
    average_risk = models.FloatField(null=True)
    eligible = models.BooleanField()
    rank = models.SmallIntegerField(null=True)  # 1..n among eligible routes

    class Meta:
        db_table = "trips_route_option"
        ordering = ["generation", "position"]

    def __str__(self) -> str:
        return self.label
