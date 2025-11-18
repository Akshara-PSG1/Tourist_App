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
  // prefer Google Geocoding if API key is available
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

  // fallback to Nominatim (best-effort)
  try {
    // restrict Nominatim to Coimbatore by using a viewbox and bounded=1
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

export async function POST(req: Request) {
  await ensureDataFile();
  try {
    const body = await req.json();
    const { name, email, scamType, description, location, lat, lng, date } = body;
    if (!scamType || !description || !location) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    let point = null;
    if (typeof lat === 'number' && typeof lng === 'number') point = { lat, lng };
    else point = await geocodeLocation(location);

    const report = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name || null,
      email: email || null,
      scamType,
      description,
      location,
      lat: point ? point.lat : null,
      lng: point ? point.lng : null,
      date: date || new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };

    const raw = fs.readFileSync(REPORTS_FILE, 'utf-8');
    const arr = JSON.parse(raw || '[]');
    arr.push(report);
    fs.writeFileSync(REPORTS_FILE, JSON.stringify(arr, null, 2));

    return NextResponse.json({ ok: true, report });
  } catch (e) {
    console.error('Report save failed', e);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
