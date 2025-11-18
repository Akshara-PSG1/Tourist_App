import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const DATA_PATH = path.join(process.cwd(), 'data');
const REPORTS_FILE = path.join(DATA_PATH, 'reports.json');

async function ensureDataFile() {
  try {
    if (!fs.existsSync(DATA_PATH)) fs.mkdirSync(DATA_PATH);
    if (!fs.existsSync(REPORTS_FILE)) fs.writeFileSync(REPORTS_FILE, JSON.stringify([]));
  } catch (e) {
    console.error('Failed to ensure data file', e);
  }
}

async function geocodeLocation(q: string) {
  // prefer Google Geocoding if API key available
  try {
    const GOOGLE_KEY = process.env.GEOCODER_KEY || process.env.GOOGLE_GEOCODE_KEY;
    if (GOOGLE_KEY) {
      const gurl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}&key=${GOOGLE_KEY}`;
      const gr = await fetch(gurl);
      if (gr.ok) {
        const gj = await gr.json();
        if (gj.status === 'OK' && Array.isArray(gj.results) && gj.results.length > 0) {
          const loc = gj.results[0].geometry.location;
          return { lat: Number(loc.lat), lng: Number(loc.lng) };
        }
      }
    }
  } catch (e) {
    console.warn('Google geocode failed', e);
  }

  // fallback to Nominatim
  try {
    // restrict Nominatim to Coimbatore by providing a viewbox and bounded=1
    const centerLat = 11.0168;
    const centerLng = 76.9558;
    const R = 6371000;
    const radius = 12000; // meters
    const toRad = (d: number) => (d * Math.PI) / 180;
    const toDeg = (r: number) => (r * 180) / Math.PI;
    const latRad = toRad(centerLat);
    const dLat = radius / R;
    const dLng = radius / (R * Math.cos(latRad));
    const deltaLat = toDeg(dLat);
    const deltaLng = toDeg(dLng);
    const minLat = centerLat - deltaLat;
    const maxLat = centerLat + deltaLat;
    const minLng = centerLng - deltaLng;
    const maxLng = centerLng + deltaLng;

    const url = `https://nominatim.openstreetmap.org/search.php?q=${encodeURIComponent(q)}&format=jsonv2&limit=1&viewbox=${minLng},${maxLat},${maxLng},${minLat}&bounded=1`;
    const r = await fetch(url, { headers: { 'User-Agent': 'TourSafe/1.0 (contact@example.com)' } });
    if (!r.ok) return null;
    const j = await r.json();
    if (Array.isArray(j) && j.length > 0) {
      const first = j[0];
      return { lat: parseFloat(first.lat), lng: parseFloat(first.lon) };
    }
  } catch (e) {
    console.warn('Nominatim geocode failed', e);
  }
  return null;
}

function roundCoord(v: number, decimals = 4) {
  const m = Math.pow(10, decimals);
  return Math.round(v * m) / m;
}

export async function GET() {
  await ensureDataFile();
  try {
    const raw = fs.readFileSync(REPORTS_FILE, 'utf-8');
    const arr = JSON.parse(raw || '[]');

    // attempt to geocode any reports missing coordinates, persist back to file
    let changed = false;
    for (const r of arr) {
      if ((r.lat == null || r.lng == null) && r.location) {
        const g = await geocodeLocation(r.location);
        if (g) {
          r.lat = g.lat;
          r.lng = g.lng;
          changed = true;
        }
      }
    }
    if (changed) {
      try {
        fs.writeFileSync(REPORTS_FILE, JSON.stringify(arr, null, 2));
      } catch (e) {
        console.warn('Failed to persist geocoded reports', e);
      }
    }

    // aggregate by rounded lat/lng (include only entries with coordinates)
    const map: Record<string, any> = {};
    for (const r of arr) {
      if (r.lat == null || r.lng == null) continue;
      const key = `${roundCoord(r.lat, 4)},${roundCoord(r.lng, 4)}`;
      if (!map[key]) {
        map[key] = { lat: roundCoord(r.lat, 4), lng: roundCoord(r.lng, 4), count: 0, scamTypes: {}, reports: [] };
      }
      map[key].count++;
      map[key].reports.push(r);
      map[key].scamTypes[r.scamType] = (map[key].scamTypes[r.scamType] || 0) + 1;
      map[key].lastReported = r.createdAt;
    }

    const results = Object.values(map).sort((a: any, b: any) => b.count - a.count);
    return NextResponse.json({ ok: true, data: results });
  } catch (e) {
    console.error('Failed to read reports', e);
    return NextResponse.json({ ok: false, data: [] });
  }
}
