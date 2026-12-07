"""`trips_checkpoint`: a weather-sampling point (data-model.md §2). Database schema only."""

from django.db import models


class CheckpointEntity(models.Model):
    route = models.ForeignKey(
        "trips.RouteOptionEntity", on_delete=models.CASCADE, related_name="checkpoints"
    )
    index = models.IntegerField()
    mile = models.FloatField()
    lat = models.FloatField()
    lon = models.FloatField()
    eta = models.DateTimeField()
    weather_update = models.ForeignKey(
        "trips.WeatherUpdateEntity", null=True, on_delete=models.SET_NULL, related_name="+"
    )
    # null = no forecast yet (the ETA is past the forecast horizon)
    wind_mph = models.FloatField(null=True)
    gust_mph = models.FloatField(null=True)
    rain_in_hr = models.FloatField(null=True)
    snow_in_hr = models.FloatField(null=True)
    valid_hour = models.DateTimeField(null=True)
    wind_level = models.SmallIntegerField(null=True)
    rain_level = models.SmallIntegerField(null=True)
    snow_level = models.SmallIntegerField(null=True)
    load_level = models.SmallIntegerField(null=True)
    level = models.SmallIntegerField(null=True)
    factors = models.CharField(max_length=40, default="")  # for example "wind,load"
    reason = models.CharField(max_length=200, default="")

    class Meta:
        db_table = "trips_checkpoint"
        ordering = ["index"]
        constraints = [
            models.UniqueConstraint(fields=["route", "index"], name="checkpoint_route_index"),
        ]

    def __str__(self) -> str:
        return f"checkpoint {self.index} at mile {self.mile:.1f}"
