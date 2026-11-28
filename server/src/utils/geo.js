/**
 * Haversine distance in meters between two WGS84 lat/lng coordinates.
 */
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function isValidCoord(lat, lng) {
  return (
    lat !== null &&
    lng !== null &&
    lat !== undefined &&
    lng !== undefined &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lng)) &&
    Math.abs(Number(lat)) <= 90 &&
    Math.abs(Number(lng)) <= 180 &&
    (Number(lat) !== 0 || Number(lng) !== 0)
  );
}

/**
 * Reverse Geocode Latitude & Longitude using OpenStreetMap Nominatim API
 * Returns human-readable street/area address with graceful fallback.
 */
export async function reverseGeocode(lat, lng) {
  if (!isValidCoord(lat, lng)) {
    return 'Unknown Location';
  }

  const cleanLat = Number(lat).toFixed(6);
  const cleanLng = Number(lng).toFixed(6);
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${cleanLat}&lon=${cleanLng}&zoom=18&addressdetails=1`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000); // 4 second timeout

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'FieldAttendanceTracker/1.0 (support@trackdesk.demo)',
        'Accept': 'application/json',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (data && data.display_name) {
        return data.display_name;
      }
    }
  } catch (err) {
    // Graceful fallback to formatted coordinates if Nominatim is rate-limited or offline
    console.warn(`[reverseGeocode] Nominatim reverse geocode fallback for (${cleanLat}, ${cleanLng}):`, err.message);
  }

  return `Location near Lat: ${cleanLat}, Lng: ${cleanLng}`;
}

/**
 * Calculates total cumulative distance (in KM) traveled along a journey route.
 */
export function calculateRouteDistanceKm(checkInLat, checkInLng, stops = [], checkOutLat, checkOutLng) {
  const points = [];
  if (isValidCoord(checkInLat, checkInLng)) {
    points.push({ lat: Number(checkInLat), lng: Number(checkInLng) });
  }
  if (Array.isArray(stops)) {
    for (const s of stops) {
      if (isValidCoord(s?.latitude, s?.longitude)) {
        points.push({ lat: Number(s.latitude), lng: Number(s.longitude) });
      }
    }
  }
  if (isValidCoord(checkOutLat, checkOutLng)) {
    points.push({ lat: Number(checkOutLat), lng: Number(checkOutLng) });
  }

  let totalMeters = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const d = haversineMeters(points[i].lat, points[i].lng, points[i + 1].lat, points[i + 1].lng);
    totalMeters += d;
  }
  return Number((totalMeters / 1000).toFixed(1));
}
