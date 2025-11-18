(async () => {
  const ports = Array.from({ length: 11 }, (_, i) => 3000 + i);
  for (const p of ports) {
    const url = `http://localhost:${p}/api/danger-zones`;
    try {
      const r = await fetch(url, { cache: 'no-store' });
      const json = await r.json();
      const count = Array.isArray(json.data) ? json.data.length : (json.data ? Object.keys(json.data).length : 'unknown');
      console.log(`PORT:${p} OK source:${json.source} zones:${count}`);
      console.log(JSON.stringify(json, null, 2));
      process.exit(0);
    } catch (e) {
      // ignore
    }
  }
  console.error('No endpoint found on ports 3000-3010');
  process.exit(2);
})();
