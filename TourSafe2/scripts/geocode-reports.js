(async () => {
  const fs = require('fs');
  const path = require('path');
  const DATA_PATH = path.join(process.cwd(), 'data');
  const FILE = path.join(DATA_PATH, 'reports.json');

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  if (!fs.existsSync(FILE)) {
    console.error('reports.json not found at', FILE);
    process.exit(1);
  }

  const raw = fs.readFileSync(FILE, 'utf8');
  let arr = [];
  try { arr = JSON.parse(raw || '[]'); } catch (e) { console.error('Failed to parse JSON', e); process.exit(1); }

  const geocode = async (q) => {
    // try Google if key available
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
      console.warn('google geocode error', e);
    }

    try {
      const url = `https://nominatim.openstreetmap.org/search.php?q=${encodeURIComponent(q)}&format=jsonv2&limit=1`;
      const res = await fetch(url, { headers: { 'User-Agent': 'TourSafe/1.0 (contact@example.com)' } });
      if (!res.ok) return null;
      const j = await res.json();
      if (Array.isArray(j) && j.length > 0) {
        return { lat: parseFloat(j[0].lat), lng: parseFloat(j[0].lon) };
      }
    } catch (e) {
      console.warn('geocode error', e);
    }
    return null;
  };

  let changed = false;
  for (let i = 0; i < arr.length; i++) {
    const r = arr[i];
    if ((r.lat == null || r.lng == null) && r.location) {
      console.log('Geocoding:', r.location);
      // try multiple variants to improve chance of match
      const variants = [r.location, `${r.location}, Coimbatore`, `${r.location}, Coimbatore, India`];
      let found = null;
      for (const v of variants) {
        const g = await geocode(v);
        if (g) {
          found = g;
          console.log(' -> matched variant:', v);
          break;
        }
        // be polite between queries
        await sleep(800);
      }
      if (found) {
        r.lat = found.lat;
        r.lng = found.lng;
        changed = true;
        console.log(' ->', found.lat, found.lng);
      } else {
        console.log(' -> not found');
      }
      // pause a bit before next record
      await sleep(1200);
    }
  }

  if (changed) {
    fs.writeFileSync(FILE, JSON.stringify(arr, null, 2));
    console.log('Updated', FILE);
  } else {
    console.log('No changes made');
  }
})();
