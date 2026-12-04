import math
from typing import Any, Dict, List, Optional, Tuple

from database import list_zones

try:
    from geopy.distance import geodesic  # type: ignore
except ImportError:
    geodesic = None


def _distance_meters(coord1: Tuple[float, float], coord2: Tuple[float, float]) -> float:
    if geodesic is not None:
        return float(geodesic(coord1, coord2).meters)

    lat1, lon1 = map(math.radians, coord1)
    lat2, lon2 = map(math.radians, coord2)
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    c = 2 * math.asin(math.sqrt(a))
    return 6371000.0 * c


def get_active_zones() -> List[Dict[str, Any]]:
    return list_zones()


def is_inside_zone(user_location: Tuple[float, float]) -> Optional[str]:
    """Return the first hazard zone within its configured radius of user_location, or None."""
    for zone in get_active_zones():
        coords = (zone["lat"], zone["lng"])
        if _distance_meters(user_location, coords) < float(zone.get("radius_m", 100.0)):
            return zone["zone_id"]
    return None


def evaluate_geofence(lat: float, lng: float) -> Dict[str, Any]:
    """Compute geodesic distance to every dynamic hazard zone and active breach status."""
    user_loc = (lat, lng)
    distances = []
    breached_zone: Optional[str] = None

    for info in get_active_zones():
        coords = (info["lat"], info["lng"])
        radius_m = float(info.get("radius_m", 100.0))
        dist = round(_distance_meters(user_loc, coords), 2)
        inside = dist < radius_m
        if inside and breached_zone is None:
            breached_zone = info["zone_id"]
        distances.append({
            "zone_id": info["zone_id"],
            "name": info["name"],
            "coords": {"lat": info["lat"], "lng": info["lng"]},
            "radius_m": radius_m,
            "risk": info["risk"],
            "sensors": info["sensors"],
            "distance_m": dist,
            "inside": inside,
        })

    return {
        "user_location": {"lat": lat, "lng": lng},
        "breached_zone": breached_zone,
        "status": "BREACH" if breached_zone else "SAFE",
        "zones": distances,
    }
