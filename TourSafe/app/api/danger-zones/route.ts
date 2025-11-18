import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { DANGER_ZONES, type DangerZone } from "@/constants/dangerzones";

function haversineDistanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const aa = sinDLat * sinDLat + sinDLon * sinDLon * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1 - aa));
  return R * c;
}

function centroidOfCoords(coords: number[][]) {
  // simple average centroid for a ring
  let sumLat = 0;
  let sumLng = 0;
  for (const [lng, lat] of coords) {
    sumLat += lat;
    sumLng += lng;
  }
  return { lat: sumLat / coords.length, lng: sumLng / coords.length };
}

function maxDistanceFrom(center: { lat: number; lng: number }, coords: number[][]) {
  let m = 0;
  for (const [lng, lat] of coords) {
    const d = haversineDistanceMeters(center, { lat, lng });
    if (d > m) m = d;
  }
  return m;
}

function featureToDangerZones(f: any, idx: number): DangerZone | null {
  try {
    const props = f.properties || {};
    const geom = f.geometry || f;
    if (!geom || !geom.type) return null;
    if (geom.type === "Point") {
      const [lng, lat] = geom.coordinates;
      const radius = props.radiusMeters || props.radius || props.r || 200;
      return {
        id: props.id || f.id || `zone-${idx}`,
        name: props.name || props.title || `Zone ${idx}`,
        center: { lat, lng },
        radiusMeters: Number(radius) || 200,
        category: props.category || "other",
        description: props.description || props.note || ""
      } as DangerZone;
    }

    if (geom.type === "Polygon") {
      const ring = geom.coordinates[0];
      const center = centroidOfCoords(ring);
      const radius = maxDistanceFrom(center, ring);
      return {
        id: props.id || f.id || `zone-${idx}`,
        name: props.name || props.title || `Zone ${idx}`,
        center,
        radiusMeters: Math.max(100, Math.round(radius)),
        category: props.category || "other",
        description: props.description || ""
      } as DangerZone;
    }

    if (geom.type === "MultiPolygon") {
      // pick largest polygon (by number of coords) and convert
      let bestRing: number[][] | null = null;
      for (const poly of geom.coordinates) {
        const ring = poly[0];
        if (!bestRing || ring.length > bestRing.length) bestRing = ring;
      }
      if (bestRing) {
        const center = centroidOfCoords(bestRing);
        const radius = maxDistanceFrom(center, bestRing);
        return {
          id: props.id || f.id || `zone-${idx}`,
          name: props.name || props.title || `Zone ${idx}`,
          center,
          radiusMeters: Math.max(100, Math.round(radius)),
          category: props.category || "other",
          description: props.description || ""
        } as DangerZone;
      }
    }
  } catch (e) {
    // continue
  }
  return null;
}

async function geojsonToZones(obj: any): Promise<DangerZone[]> {
  const out: DangerZone[] = [];
  if (!obj) return out;
  if (obj.type === "FeatureCollection" && Array.isArray(obj.features)) {
    for (let i = 0; i < obj.features.length; i++) {
      const z = featureToDangerZones(obj.features[i], i);
      if (z) out.push(z);
    }
    return out;
  }
  // single feature or array
  if (obj.type === "Feature") {
    const z = featureToDangerZones(obj, 0);
    if (z) out.push(z);
    return out;
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const z = featureToDangerZones(obj[i], i);
      if (z) out.push(z);
    }
    return out;
  }
  return out;
}

export async function GET() {
  // Priority: DANGER_ZONES_SOURCE env (URL) -> local data/danger-zones.geojson -> bundled fallback
  try {
    const src = process.env.DANGER_ZONES_SOURCE;
    if (src) {
      try {
        const res = await fetch(src, { headers: { "User-Agent": "TourSafe/1.0" } });
        if (res.ok) {
          const j = await res.json();
          const zones = await geojsonToZones(j);
          if (zones.length > 0) return NextResponse.json({ data: zones, source: src });
        }
      } catch (e) {
        console.warn("Failed to fetch DANGER_ZONES_SOURCE", e);
      }
    }

    // try local file data/danger-zones.geojson
    try {
      const fp = path.join(process.cwd(), "data", "danger-zones.geojson");
      const txt = await fs.readFile(fp, "utf8");
      const j = JSON.parse(txt);
      const zones = await geojsonToZones(j);
      if (zones.length > 0) return NextResponse.json({ data: zones, source: "local" });
    } catch (e) {
      // ignore and fall back
    }
  } catch (e) {
    console.warn("danger-zones api error", e);
  }

  // fallback to bundled sample dataset
  return NextResponse.json({ data: DANGER_ZONES, source: "fallback" });
}
