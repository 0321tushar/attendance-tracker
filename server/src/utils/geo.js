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
    const timeoutId = setTimeout(() => controller.abort(), 4000);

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
    console.warn(`[reverseGeocode] Nominatim fallback for (${cleanLat}, ${cleanLng}):`, err.message);
  }

  return `Location near Lat: ${cleanLat}, Lng: ${cleanLng}`;
}

/**
 * Fetches shortest driving/road path distance in KM between two coordinates
 * using the free OpenStreetMap OSRM routing engine, falling back to Haversine.
 */
export async function getShortestRoadKm(lat1, lng1, lat2, lng2) {
  if (!isValidCoord(lat1, lng1) || !isValidCoord(lat2, lng2)) return 0;

  const directMeters = haversineMeters(Number(lat1), Number(lng1), Number(lat2), Number(lng2));
  if (directMeters < 30) return 0;

  const url = `https://router.project-osrm.org/route/v1/driving/${Number(lng1)},${Number(lat1)};${Number(lng2)},${Number(lat2)}?overview=false`;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const distMeters = data?.routes?.[0]?.distance;
      if (Number.isFinite(distMeters) && distMeters >= 0) {
        return Number((distMeters / 1000).toFixed(1));
      }
    }
  } catch (_) {
    // Graceful fallback to Haversine direct distance
  }

  return Number((directMeters / 1000).toFixed(1));
}

/**
 * Calculates cumulative Haversine distance (KM) along a journey route (fast synchronous).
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
    if (d >= 30) totalMeters += d;
  }
  return Number((totalMeters / 1000).toFixed(1));
}

/**
 * Computes shortest-path KM across all legs (comparing Main Office HQ vs Home/Start point
 * for the first leg, and using OSRM shortest road path between distinct stops).
 */
export async function calculateShortestPathRouteKm(checkInLat, checkInLng, stops = [], checkOutLat, checkOutLng, hqCoord = null) {
  const points = [];
  if (isValidCoord(checkInLat, checkInLng)) {
    points.push({ lat: Number(checkInLat), lng: Number(checkInLng) });
  }
  if (Array.isArray(stops)) {
    for (const s of stops) {
      if (isValidCoord(s?.latitude, s?.longitude)) {
        const prev = points[points.length - 1];
        if (!prev || haversineMeters(prev.lat, prev.lng, Number(s.latitude), Number(s.longitude)) >= 30) {
          points.push({ lat: Number(s.latitude), lng: Number(s.longitude) });
        }
      }
    }
  }
  if (isValidCoord(checkOutLat, checkOutLng)) {
    const prev = points[points.length - 1];
    if (!prev || haversineMeters(prev.lat, prev.lng, Number(checkOutLat), Number(checkOutLng)) >= 30) {
      points.push({ lat: Number(checkOutLat), lng: Number(checkOutLng) });
    }
  }

  if (points.length <= 1) return 0;

  let totalKm = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const fromPt = points[i];
    const toPt = points[i + 1];
    let legKm = await getShortestRoadKm(fromPt.lat, fromPt.lng, toPt.lat, toPt.lng);

    // For the first travel leg (from Home/Start to 1st customer/work office),
    // compare distance from Main Office HQ vs Start point and take the shorter path
    if (i === 0 && hqCoord && isValidCoord(hqCoord.lat, hqCoord.lng)) {
      const hqDistMeters = haversineMeters(Number(hqCoord.lat), Number(hqCoord.lng), toPt.lat, toPt.lng);
      const startDistMeters = haversineMeters(fromPt.lat, fromPt.lng, toPt.lat, toPt.lng);
      if (hqDistMeters < startDistMeters && hqDistMeters >= 30) {
        const hqLegKm = await getShortestRoadKm(hqCoord.lat, hqCoord.lng, toPt.lat, toPt.lng);
        legKm = Math.min(legKm, hqLegKm);
      }
    }

    totalKm += legKm;
  }

  return Number(totalKm.toFixed(1));
}
