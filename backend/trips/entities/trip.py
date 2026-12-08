"""`trips_trip`: one planned trip (data-model.md §2). Database schema only."""

import uuid

from django.db import models


class TripEntity(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    origin_label = models.CharField(max_length=255)
    origin_lat = models.FloatField()
    origin_lon = models.FloatField()
    destination_label = models.CharField(max_length=255)
    destination_lat = models.FloatField()
    destination_lon = models.FloatField()
    departure_at = models.DateTimeField()
    load_lb = models.IntegerField()
    clock_mode = models.CharField(max_length=10)
    status = models.CharField(max_length=10, db_index=True)
    selected_route = models.ForeignKey(
        "trips.RouteOptionEntity", null=True, on_delete=models.SET_NULL, related_name="+"
    )
    recommended_route = models.ForeignKey(
        "trips.RouteOptionEntity", null=True, on_delete=models.SET_NULL, related_name="+"
    )
    recommendation_criterion = models.CharField(max_length=20, default="")
    recommendation_blocked = models.BooleanField(default=False)
    recommendation_explanation = models.TextField(default="")
    recommendation_advice = models.TextField(default="")
    route_notice = models.TextField(default="")
    schedule_knots = models.JSONField(default=list)  # [[iso_time, meters], ...]
    progress_meters = models.FloatField(default=0.0)
    anchor_lat = models.FloatField(null=True)
    anchor_lon = models.FloatField(null=True)
    anchor_since = models.DateTimeField(null=True)
    last_observed_at = models.DateTimeField(null=True)
    changed_checkpoints = models.JSONField(default=list)  # ["route_id:index", ...] (FR-025j)
    revision = models.IntegerField(default=0)  # optimistic concurrency: +1 on every save
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "trips_trip"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(load_lb__gte=1, load_lb__lte=80_000), name="trip_load_lb_range"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.origin_label} → {self.destination_label} ({self.status})"
