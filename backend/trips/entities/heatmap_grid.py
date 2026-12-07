"""`trips_heatmap_grid`: one update's corridor grid (data-model.md §2). Database schema only."""

from django.db import models


class HeatmapGridEntity(models.Model):
    weather_update = models.OneToOneField(
        "trips.WeatherUpdateEntity",
        on_delete=models.CASCADE,
        primary_key=True,
        related_name="heatmap",
    )
    meta = models.JSONField()  # bbox, rows, cols, cell_deg, frames_start, hours, scales/offsets
    mask = models.BinaryField()  # bitset of cells inside the corridor
    risk = models.BinaryField()  # uint8, hours x cells
    wind = models.BinaryField()
    rain = models.BinaryField()
    snow = models.BinaryField()

    class Meta:
        db_table = "trips_heatmap_grid"

    def __str__(self) -> str:
        return f"heatmap of update {self.weather_update_id}"
