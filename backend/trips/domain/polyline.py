"""Google-style polyline with 6 decimals (the routing provider's format), for routes built here."""

from __future__ import annotations

from collections.abc import Iterable

from trips.domain.models import GeoPoint


def _chunk(value: int) -> str:
    value = ~(value << 1) if value < 0 else value << 1
    out = []
    while value >= 0x20:
        out.append(chr((0x20 | (value & 0x1F)) + 63))
        value >>= 5
    out.append(chr(value + 63))
    return "".join(out)


def encode_polyline6(points: Iterable[GeoPoint]) -> str:
    out: list[str] = []
    last_lat = last_lon = 0
    for p in points:
        lat, lon = round(p.lat * 1e6), round(p.lon * 1e6)
        out += [_chunk(lat - last_lat), _chunk(lon - last_lon)]
        last_lat, last_lon = lat, lon
    return "".join(out)
