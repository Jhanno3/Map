"""One-off generator for the frontend's sample data (api/mock). Follows the spec rules (FR-006..FR-020).

Not app code: the real rules will live in backend/trips/domain. Output matches SDD/04-plan/contracts/api.md.
"""

import base64
import json
import math
import sys
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "frontend/src/api/mock"
M_PER_MI = 1609.344
DEPART = datetime(2026, 12, 8, 12, 0, tzinfo=UTC)
LOAD = 42000

CITIES = {
    "Dallas": (32.7767, -96.7970), "Denver": (39.7392, -104.9903),
    "WichitaFalls": (33.9137, -98.4934), "Childress": (34.4265, -100.2040), "Amarillo": (35.2220, -101.8313),
    "Dumas": (35.8656, -101.9732), "Stratford": (36.3364, -102.0724), "BoiseCity": (36.7292, -102.5132),
    "Springfield": (37.4084, -102.6157), "Lamar": (38.0872, -102.6208), "KitCarson": (38.7636, -102.7952),
    "Limon": (39.2639, -103.6922),
    "OKC": (35.4676, -97.5164), "Wichita": (37.6872, -97.3301), "Salina": (38.8403, -97.6114),
    "Hays": (38.8792, -99.3268), "Colby": (39.3958, -101.0524),
    "Abilene": (32.4487, -99.7331), "Lubbock": (33.5779, -101.8552), "Clovis": (34.4048, -103.2052),
    "SantaRosa": (34.9387, -104.6825), "LasVegasNM": (35.5939, -105.2239), "Raton": (36.9034, -104.4391),
    "Trinidad": (37.1695, -104.5005), "Pueblo": (38.2544, -104.6091), "ColoradoSprings": (38.8339, -104.8214),
}
ROUTES = [
    ("Route A · US-287 direct", 57, ["Dallas", "WichitaFalls", "Childress", "Amarillo", "Dumas", "Stratford",
                                     "BoiseCity", "Springfield", "Lamar", "KitCarson", "Limon", "Denver"]),
    ("Route B · North via I-35 / I-70", 63, ["Dallas", "OKC", "Wichita", "Salina", "Hays", "Colby", "Limon", "Denver"]),
    ("Route C · South via I-20 / I-25", 60, ["Dallas", "Abilene", "Lubbock", "Clovis", "SantaRosa", "LasVegasNM",
                                             "Raton", "Trinidad", "Pueblo", "ColoradoSprings", "Denver"]),
]


def hav_mi(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(h))


def encode(points, precision=6):
    f = 10**precision
    out, plat, plon = [], 0, 0
    for lat, lon in points:
        ilat, ilon = round(lat * f), round(lon * f)
        for d in (ilat - plat, ilon - plon):
            v = ~(d << 1) if d < 0 else d << 1
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1F)) + 63))
                v >>= 5
            out.append(chr(v + 63))
        plat, plon = ilat, ilon
    return "".join(out)


def densify(pts, step_mi=8):
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(hav_mi(a, b) // step_mi))
        for k in range(1, n + 1):
            out.append((a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n))
    return out


def weather(lat, lon, t):
    """Synthetic field: a wind/rain storm drifting north-east + a snow band over Kansas/Colorado."""
    cy, cx = 34.3 + 0.10 * t, -103.2 + 0.30 * t
    g = math.exp(-(((lat - cy) / 1.3) ** 2 + ((lon - cx) / 1.8) ** 2))
    wind = max(0.0, 11 + 47 * g + 5 * math.sin(lon / 1.7 + t / 5))
    rain = max(0.0, 1.15 * g - 0.08)
    snow = max(0.0, 3.2 * max(0.0, (lat - 38.4) / 1.4) * (0.55 + 0.45 * math.sin(t / 6 + lon / 2)) - 0.2)
    return {"wind_mph": round(wind, 1), "gust_mph": round(wind * 1.35 + 3, 1),
            "rain_in_hr": round(rain, 2), "snow_in_hr": round(snow, 2)}


def lvl(v, edges, upper_inclusive_severe):
    # edges = (moderate, high, severe, no_travel); lower-inclusive/upper-exclusive; severe upper inclusive for rain/snow
    m, h, s, n = edges
    if v < m:
        return 1
    if v < h:
        return 2
    if v < s:
        return 3
    if (v <= n) if upper_inclusive_severe else (v < n):
        return 4
    return 5


def classify(w):
    levels = {"wind": lvl(w["wind_mph"], (25, 35, 45, 55), False),
              "rain": lvl(w["rain_in_hr"], (0.10, 0.25, 0.50, 1.00), True),
              "snow": lvl(w["snow_in_hr"], (0.5, 1.0, 2.0, 3.0), True)}
    load_level, wind = 1, w["wind_mph"]
    if 45 <= wind < 55 and LOAD > 30000:
        load_level = 5
    elif 35 <= wind < 45 and LOAD > 40000:
        load_level = 4
    level = max(*levels.values(), load_level)
    factors = [f for f, v in levels.items() if v == level]
    if load_level == level and level > 1:
        factors.append("load")
    names = {1: "Low", 2: "Moderate", 3: "High", 4: "Severe", 5: "No Travel"}
    if level == 1:
        reason = ""
    elif "load" in factors:
        lim = "30,000" if load_level == 5 else "40,000"
        reason = f"Wind {wind:.0f} mph with load {LOAD:,} lb > {lim} lb → {names[level]}"
    else:
        f = factors[0]
        val = {"wind": f"Wind {wind:.0f} mph", "rain": f"Rain {w['rain_in_hr']:.2f} in/hr",
               "snow": f"Snow {w['snow_in_hr']:.1f} in/hr"}[f]
        reason = f"{val} → {names[level]}"
    return levels, level, factors, reason


def iso(d):
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


wu_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, "wu0"))
trip_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, "trip"))
built = []
for label, mph, names in ROUTES:
    pts = densify([CITIES[n] for n in names])
    cum_mi = [0.0]
    for a, b in zip(pts, pts[1:]):
        cum_mi.append(cum_mi[-1] + hav_mi(a, b))
    built.append((label, mph, pts, cum_mi))

shortest = min(r[3][-1] for r in built)
interval = 10 if shortest < 300 else 25 if shortest <= 1000 else 50


def point_at(pts, cum, mile):
    for i in range(1, len(cum)):
        if mile <= cum[i]:
            k = (mile - cum[i - 1]) / (cum[i] - cum[i - 1] or 1)
            return (pts[i - 1][0] + k * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + k * (pts[i][1] - pts[i - 1][1]))
    return pts[-1]


routes = []
for idx, (label, mph, pts, cum) in enumerate(built):
    total = cum[-1]
    miles = [0.0]
    m = interval
    while m < total:
        miles.append(float(m))
        m += interval
    miles.append(total)
    cps = []
    for i, mile in enumerate(miles):
        lat, lon = point_at(pts, cum, mile)
        eta = DEPART + timedelta(hours=mile / mph)
        hour = round((eta - DEPART).total_seconds() / 3600)
        w = weather(lat, lon, hour)
        levels, level, factors, reason = classify(w)
        cps.append({"index": i, "mile": round(mile, 1), "lat": round(lat, 5), "lon": round(lon, 5), "eta": iso(eta),
                    "weather": w, "levels": levels, "level": level, "factors": factors, "reason": reason})
    segs = []
    for a, b in zip(cps, cps[1:]):
        segs.append({"from_mile": a["mile"], "to_mile": b["mile"], "level": max(a["level"], b["level"])})
    by = {k: 0.0 for k in range(1, 6)}
    for s in segs:
        by[s["level"]] += s["to_mile"] - s["from_mile"]
    avg = sum(k * v for k, v in by.items()) / total
    routes.append({
        "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"route{idx}")), "label": label, "generation": 0,
        "geometry": encode(pts),
        "profile": {"cum_seconds": [round(c / mph * 3600, 1) for c in cum], "cum_meters": [round(c * M_PER_MI, 1) for c in cum]},
        "summary": {"total_miles": round(total, 1), "travel_seconds": round(total / mph * 3600),
                    "severe_miles": round(by[4], 1), "high_miles": round(by[3], 1), "no_travel_miles": round(by[5], 1),
                    "unknown_miles": 0, "average_risk": round(avg, 2), "eligible": by[5] == 0, "rank": None},
        "segments": segs, "checkpoints": cps,
    })

eligible = sorted([r for r in routes if r["summary"]["eligible"]],
                  key=lambda r: (r["summary"]["severe_miles"], r["summary"]["high_miles"],
                                 r["summary"]["average_risk"], r["summary"]["travel_seconds"]))
for i, r in enumerate(eligible):
    r["summary"]["rank"] = i + 1
letter = {r["id"]: "ABC"[i] for i, r in enumerate(routes)}
if not eligible:
    rec = {"route_id": None, "criterion": None, "explanation": "Every route crosses No Travel conditions.",
           "blocked": True, "advice": "Do not travel. Find a safe place to stay (hotel or truck stop) until the weather improves."}
else:
    best = eligible[0]
    b = best["summary"]
    if len(eligible) == 1:
        crit, expl = "only_eligible", f"Route {letter[best['id']]} is the only route without No Travel miles."
    else:
        s2 = eligible[1]["summary"]
        L2 = letter[eligible[1]["id"]]
        if b["severe_miles"] != s2["severe_miles"]:
            crit, expl = "severe_miles", f"{b['severe_miles']:.0f} Severe miles vs {s2['severe_miles']:.0f} on Route {L2}."
        elif b["high_miles"] != s2["high_miles"]:
            crit, expl = "high_miles", f"Tied on Severe miles; {b['high_miles']:.0f} High miles vs {s2['high_miles']:.0f} on Route {L2}."
        elif b["average_risk"] != s2["average_risk"]:
            crit, expl = "average_risk", f"Lower average risk ({b['average_risk']:.2f} vs {s2['average_risk']:.2f} on Route {L2})."
        else:
            crit, expl = "travel_time", f"Equal risk; shorter travel time than Route {L2}."
    blocked = [letter[r["id"]] for r in routes if not r["summary"]["eligible"]]
    if blocked:
        expl += f" Route {', '.join(blocked)} crosses No Travel miles at this load, so it is not eligible."
    rec = {"route_id": best["id"], "criterion": crit, "explanation": expl, "blocked": False, "advice": None}

sel = next((r for r in routes if r["id"] == rec["route_id"]), routes[0])
knots = [[iso(DEPART + timedelta(seconds=s)), m] for s, m in zip(sel["profile"]["cum_seconds"], sel["profile"]["cum_meters"])]
trip = {
    "id": trip_id, "status": "planned", "clock_mode": "live",
    "origin": {"label": "Dallas, Texas, United States", "lat": 32.7767, "lon": -96.7970},
    "destination": {"label": "Denver, Colorado, United States", "lat": 39.7392, "lon": -104.9903},
    "departure_at": iso(DEPART), "load_lb": LOAD, "interval_miles": interval,
    "selected_route_id": None, "progress_miles": 0, "truck_position": {"lat": 32.7767, "lon": -96.7970},
    "routes": routes, "alternatives": [], "recommendation": rec, "schedule": {"knots": knots}, "pauses": [],
    "weather_updates": [{"id": wu_id, "issued_at": iso(DEPART), "horizon_end": iso(DEPART + timedelta(hours=48)), "reason": "plan"}],
    "forecast_limit": {"at": iso(DEPART + timedelta(hours=48)), "mile": sel["summary"]["total_miles"]},
    "changed_checkpoints": [], "events": [],
}

# Heatmap grid
west, south, cell = -106.6, 31.6, 0.45
cols, rows = 25, 21
lines = [r[2] for r in built]
mask_bits = bytearray((rows * cols + 7) // 8)
cells = []
for j in range(rows):
    for i in range(cols):
        lat, lon = south + (j + 0.5) * cell, west + (i + 0.5) * cell
        near = min(hav_mi((lat, lon), p) for line in lines for p in line[::2])
        if near <= 70:
            k = j * cols + i
            mask_bits[k >> 3] |= 1 << (k & 7)
            cells.append((lat, lon))
H = 49
layers = {k: bytearray(H * len(cells)) for k in ("risk", "wind", "rain", "snow")}
for h in range(H):
    for c, (lat, lon) in enumerate(cells):
        w = weather(lat, lon, h)
        _, level, _, _ = classify(w)
        k = h * len(cells) + c
        layers["risk"][k] = level
        layers["wind"][k] = min(254, round(w["wind_mph"] / 0.5))
        layers["rain"][k] = min(254, round(w["rain_in_hr"] / 0.01))
        layers["snow"][k] = min(254, round(w["snow_in_hr"] / 0.02))
scales = {"risk": 1, "wind": 0.5, "rain": 0.01, "snow": 0.02}
heat = {
    "weather_update_id": wu_id, "frames_start": iso(DEPART), "hours": H,
    "grid": {"west": west, "south": south, "east": round(west + cols * cell, 4), "north": round(south + rows * cell, 4),
             "rows": rows, "cols": cols, "cell_deg": cell},
    "mask": base64.b64encode(bytes(mask_bits)).decode(),
    "layers": {k: {"data": base64.b64encode(bytes(v)).decode(), "scale": scales[k], "offset": 0} for k, v in layers.items()},
}

OUT.mkdir(parents=True, exist_ok=True)
(OUT / "sampleTrip.json").write_text(json.dumps(trip, ensure_ascii=False, indent=1), encoding="utf-8")
(OUT / "sampleHeatmap.json").write_text(json.dumps(heat), encoding="utf-8")
for r in routes:
    s = r["summary"]
    print(letter[r["id"]], s["total_miles"], "mi", round(s["travel_seconds"] / 3600, 1), "h | severe", s["severe_miles"],
          "high", s["high_miles"], "NT", s["no_travel_miles"], "avg", s["average_risk"], "rank", s["rank"],
          "| levels", [c["level"] for c in r["checkpoints"]])
print("interval", interval, "| rec", letter.get(rec["route_id"]), rec["criterion"], "|", rec["explanation"])
print("heat cells", len(cells), "of", rows * cols)
