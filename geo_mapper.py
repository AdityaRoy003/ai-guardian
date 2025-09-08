import folium
from geopy.distance import geodesic

# Define hazard zones
hazard_zones = {
    "Zone A": (26.8500, 80.9490),
    "Zone B": (26.8600, 80.9600)
}

def is_inside_zone(user_location):
    for zone, coords in hazard_zones.items():
        if geodesic(user_location, coords).meters < 100:  # within 100m
            return zone
    return None

def render_map(user_location):
    m = folium.Map(location=user_location, zoom_start=15)
    folium.Marker(user_location, tooltip="You").add_to(m)
    for zone, coords in hazard_zones.items():
        folium.Circle(coords, radius=100, color="red", fill=True, tooltip=zone).add_to(m)
    return m
