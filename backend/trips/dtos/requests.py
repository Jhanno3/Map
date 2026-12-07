"""Request contracts, built by controllers from validated input."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True, slots=True)
class PlaceRequest:
    label: str
    lat: float
    lon: float


@dataclass(frozen=True, slots=True)
class PlanTripRequest:
    origin: PlaceRequest
    destination: PlaceRequest
    departure_at: datetime
    load_lb: int
    clock_mode: str  # "live" | "simulated"
