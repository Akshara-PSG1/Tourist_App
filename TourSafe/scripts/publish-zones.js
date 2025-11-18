const fs = require('fs');
const path = require('path');

const SRC = path.join(process.cwd(), 'scripts', 'authoritative-zones.json');
const OUT_DIR = path.join(process.cwd(), 'data');
const OUT_FILE = path.join(OUT_DIR, 'danger-zones.geojson');

try {
  const txt = fs.readFileSync(SRC, 'utf8');
  const zones = JSON.parse(txt);
  const fc = {
    type: 'FeatureCollection',
    features: zones.map((z) => ({
      type: 'Feature',
      properties: {
        id: z.id,
        name: z.name,
        radiusMeters: z.radiusMeters,
        category: z.category || 'other',
        description: z.description || '',
        source: z.source || 'authoritative'
      },
      geometry: {
        type: 'Point',
        coordinates: [z.center.lng, z.center.lat]
      }
    }))
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(fc, null, 2), 'utf8');
  console.log('WROTE', OUT_FILE, 'zones=', zones.length);
} catch (e) {
  console.error('Publish failed:', e.message);
  process.exit(1);
}
