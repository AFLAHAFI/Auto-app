// Routing (OSRM), place search (Nominatim) and route helpers.
const OSRM = "https://router.project-osrm.org/route/v1/driving/";
const NOMINATIM = "https://nominatim.openstreetmap.org/search";

export function haversineKm(a, b) {
  const R = 6371, t = Math.PI / 180;
  const dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Road route between two points. Falls back to a straight line if the routing server is unreachable.
export async function route(a, b) {
  const url = `${OSRM}${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7000);
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error("route " + r.status);
    const j = await r.json();
    const rt = j.routes && j.routes[0];
    if (!rt) throw new Error("no route");
    return {
      km: rt.distance / 1000,
      min: Math.max(1, Math.round(rt.duration / 60)),
      path: rt.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      real: true,
    };
  } catch (e) {
    const km = haversineKm(a, b) * 1.3;
    return { km, min: Math.max(1, Math.round(km * 3)), path: [[a.lat, a.lng], [b.lat, b.lng]], real: false };
  }
}

// Search places near Malappuram district.
export async function search(q) {
  const p = new URLSearchParams({ q, format: "json", limit: "6", countrycodes: "in", viewbox: "75.85,11.15,76.45,10.80", bounded: "1", "accept-language": "en,ml" });
  try {
    const r = await fetch(`${NOMINATIM}?${p}`, { headers: { Accept: "application/json" } });
    if (!r.ok) return [];
    const j = await r.json();
    return j.map((x) => ({ lat: +x.lat, lng: +x.lon, n: x.display_name.split(",").slice(0, 2).join(","), full: x.display_name }));
  } catch (e) { return []; }
}

// Point along a path at fraction f (0..1), plus heading in degrees.
export function along(path, f) {
  if (!path || path.length === 0) return null;
  if (path.length === 1) return { lat: path[0][0], lng: path[0][1], deg: 0 };
  const seg = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = haversineKm({ lat: path[i - 1][0], lng: path[i - 1][1] }, { lat: path[i][0], lng: path[i][1] });
    seg.push(d); total += d;
  }
  let want = Math.min(1, Math.max(0, f)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (want <= seg[i] || i === seg.length - 1) {
      const k = seg[i] ? want / seg[i] : 0;
      const [aLat, aLng] = path[i], [bLat, bLng] = path[i + 1];
      const deg = Math.atan2(bLng - aLng, bLat - aLat) * 180 / Math.PI;
      return { lat: aLat + (bLat - aLat) * k, lng: aLng + (bLng - aLng) * k, deg };
    }
    want -= seg[i];
  }
  return null;
}

export const gmapsLink = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`;
