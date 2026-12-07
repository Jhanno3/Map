"""Weather risk rules, route sampling and route recommendation.

Pure Python (no Django imports) so it is easy to unit-test.
Levels: 0 Low, 1 Moderate, 2 High, 3 Severe, 4 No Travel.
"""
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from math import asin, cos, radians, sin, sqrt

LEVELS = ["Low", "Moderate", "High", "Severe", "No Travel"]
LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = range(5)


# ---------- Risk rules (from the assessment PDF) ----------

def wind_level(mph: float) -> int:
    if mph < 25: return LOW
    if mph < 35: return MODERATE
    if mph < 45: return HIGH
    if mph < 55: return SEVERE
    return NO_TRAVEL


def rain_level(in_hr: float) -> int:
    if in_hr < 0.10: return LOW
    if in_hr < 0.25: return MODERATE
    if in_hr < 0.50: return HIGH
    if in_hr <= 1.00: return SEVERE
    return NO_TRAVEL


def snow_level(in_hr: float) -> int:
    if in_hr < 0.5: return LOW
    if in_hr < 1.0: return MODERATE
    if in_hr < 2.0: return HIGH
    if in_hr <= 3.0: return SEVERE
    return NO_TRAVEL


def classify(wind_mph: float, rain_in_hr: float, snow_in_hr: float, load_lb: float):
    """Return (level, reason). The worst condition wins, then load rules apply."""
    level = max(wind_level(wind_mph), rain_level(rain_in_hr), snow_level(snow_in_hr))
    reason = ""
    if 45 <= wind_mph < 55 and load_lb > 30_000:
        level, reason = NO_TRAVEL, "Wind 45–54 mph + load >30,000 lb"
    elif 35 <= wind_mph < 45 and load_lb > 40_000 and level < SEVERE:
        level, reason = SEVERE, "Wind 35–44 mph + load >40,000 lb"
    return level, reason


# ---------- Route sampling ----------

def haversine_miles(a, b) -> float:
    """a, b = (lat, lng)."""
    lat1, lng1, lat2, lng2 = map(radians, (*a, *b))
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lng2 - lng1) / 2) ** 2
    return 3958.8 * 2 * asin(sqrt(h))


def sample_route(coords, interval_miles: float):
    """Walk a route polyline [(lat, lng), ...] and yield one checkpoint every
    `interval_miles`, plus the destination.
    Yields (mile, segment_miles, lat, lng); segment_miles = miles this checkpoint represents."""
    seg_lengths = [haversine_miles(coords[i], coords[i + 1]) for i in range(len(coords) - 1)]
    total = sum(seg_lengths)
    target, walked, i, last = interval_miles, 0.0, 0, 0.0
    while True:
        target = min(target, total)
        while i < len(seg_lengths) - 1 and walked + seg_lengths[i] < target:
            walked += seg_lengths[i]
            i += 1
        k = 0 if seg_lengths[i] == 0 else (target - walked) / seg_lengths[i]
        lat = coords[i][0] + k * (coords[i + 1][0] - coords[i][0])
        lng = coords[i][1] + k * (coords[i + 1][1] - coords[i][1])
        yield target, target - last, lat, lng
        last = target
        if target >= total:
            return
        target += interval_miles


# ---------- Route summary and recommendation ----------

@dataclass
class Checkpoint:
    mile: float
    segment_miles: float
    lat: float
    lng: float
    eta: datetime
    wind: float
    rain: float
    snow: float
    level: int = LOW
    reason: str = ""


@dataclass
class Route:
    id: str
    name: str
    miles: float
    hours: float
    geometry: list
    checkpoints: list = field(default_factory=list)
    miles_by_level: list = field(default_factory=lambda: [0.0] * 5)
    avg_risk: float = 0.0


def build_checkpoints(route: Route, departure: datetime, interval_miles: float,
                      load_lb: float, get_weather):
    """get_weather(lat, lng, when: datetime) -> dict(wind=mph, rain=in/hr, snow=in/hr).
    ETA uses the routing API's duration, spread proportionally over the distance."""
    route.checkpoints = []
    for mile, seg, lat, lng in sample_route(route.geometry, interval_miles):
        eta = departure + timedelta(hours=route.hours * mile / route.miles)
        w = get_weather(lat, lng, eta)
        level, reason = classify(w["wind"], w["rain"], w["snow"], load_lb)
        route.checkpoints.append(Checkpoint(mile, seg, lat, lng, eta, w["wind"], w["rain"], w["snow"], level, reason))
    summarize(route)
    return route


def summarize(route: Route):
    by_level = [0.0] * 5
    for c in route.checkpoints:
        by_level[c.level] += c.segment_miles
    total = sum(by_level) or 1
    route.miles_by_level = by_level
    route.avg_risk = sum(lvl * mi for lvl, mi in enumerate(by_level)) / total
    return route


def rank_key(r: Route):
    """No Travel last, then fewest Severe miles, fewest High miles, lowest avg risk, shortest time."""
    return (r.miles_by_level[NO_TRAVEL] > 0, round(r.miles_by_level[SEVERE]),
            round(r.miles_by_level[HIGH]), round(r.avg_risk, 2), r.hours)


def recommend(routes):
    """Return (ranked_routes, reason_text)."""
    ranked = sorted(routes, key=rank_key)
    best = ranked[0]
    if len(ranked) == 1:
        return ranked, "Only one route available."
    second = ranked[1]
    if best.miles_by_level[NO_TRAVEL] > 0:
        return ranked, "Every route has No Travel miles at this load and departure time."
    if (second.miles_by_level[NO_TRAVEL] > 0):
        return ranked, f"Route {second.id} crosses {round(second.miles_by_level[NO_TRAVEL])} No Travel miles."
    b, s = best.miles_by_level, second.miles_by_level
    if round(b[SEVERE]) != round(s[SEVERE]):
        return ranked, f"{round(b[SEVERE])} Severe miles vs {round(s[SEVERE])} on route {second.id}."
    if round(b[HIGH]) != round(s[HIGH]):
        return ranked, f"Tied on Severe miles; {round(b[HIGH])} High miles vs {round(s[HIGH])} on route {second.id}."
    if round(best.avg_risk, 2) != round(second.avg_risk, 2):
        return ranked, f"Lower average risk ({best.avg_risk:.2f} vs {second.avg_risk:.2f})."
    return ranked, f"Equal risk; shorter travel time ({best.hours:.1f} h vs {second.hours:.1f} h)."
