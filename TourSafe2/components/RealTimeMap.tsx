"use client";

import React, { useEffect, useRef, useState } from "react";
import type { DangerZone } from "@/constants/dangerzones";
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap, Polygon } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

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

function Recenter({ position }: { position: { lat: number; lng: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (position) {
      map.setView([position.lat, position.lng], Math.max(map.getZoom(), 14), { animate: true });
    }
  }, [position, map]);
  return null;
}

function SetMapRef({ mapRef }: { mapRef: React.MutableRefObject<any> }) {
  const map = useMap();
  useEffect(() => {
    mapRef.current = map;
  }, [map, mapRef]);
  return null;
}

export default function RealTimeMap() {
  const [watching, setWatching] = useState(false);
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [positionAccuracy, setPositionAccuracy] = useState<number | null>(null);
  const [positionTimestamp, setPositionTimestamp] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== "undefined" ? Notification.permission : "default"
  );
  const [alerts, setAlerts] = useState<{ zoneId: string; zoneName: string; at: string }[]>([]);
  const [zones, setZones] = useState<DangerZone[] | null>(null);
  const [reports, setReports] = useState<any[] | null>(null);
  const [boundary, setBoundary] = useState<any | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastAlertRef = useRef<Record<string, number>>({});
  const ALERT_COOLDOWN = 60 * 1000;
  const mapRef = useRef<any>(null);

  // custom user location icon (SVG pin)
  const userIcon = L.divIcon({
    className: "ts-user-icon",
    html: `
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 2C8.13401 2 5 5.13401 5 9C5 13.25 12 22 12 22C12 22 19 13.25 19 9C19 5.13401 15.866 2 12 2Z" fill="#0ea5a4" stroke="#045d56" stroke-width="0.5"/>
        <circle cx="12" cy="9" r="2.5" fill="white"/>
      </svg>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
  });

  const reportIcon = L.divIcon({
    className: 'ts-report-icon',
    html: `
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="12" r="12" fill="#ef4444" stroke="#b91c1c" stroke-width="0.6" />
        <text x="12" y="16" font-size="14" text-anchor="middle" fill="white" font-family="Arial" font-weight="800">!</text>
      </svg>
    `,
    iconSize: [48, 48],
    iconAnchor: [24, 48],
  });

  useEffect(() => {
    if (typeof Notification !== "undefined") setPermission(Notification.permission);
    // fetch danger zones from API
    (async () => {
      try {
        const res = await fetch("/api/danger-zones");
        const json = await res.json();
        if (json && json.data) setZones(json.data as DangerZone[]);
      } catch (e) {
        console.warn("Failed to fetch danger zones", e);
      }

      // initial fetch aggregated user reports
      try {
        const rr = await fetch('/api/reports');
        const rj = await rr.json();
        if (rj && rj.data) setReports(rj.data as any[]);
      } catch (e) {
        console.warn('Failed to fetch reports', e);
      }

      // fetch Coimbatore boundary from Nominatim (OpenStreetMap)
      try {
        const nm = await fetch("https://nominatim.openstreetmap.org/search.php?q=Coimbatore&polygon_geojson=1&format=jsonv2");
        const nmj = await nm.json();
        if (Array.isArray(nmj) && nmj.length > 0) {
          // find first administrative boundary feature with geojson
          const candidate = nmj.find((f: any) => f.geojson && (f.type === "administrative" || f.class === "boundary" || f.category === "boundary")) || nmj[0];
          if (candidate && candidate.geojson) setBoundary(candidate.geojson);
        }
      } catch (e) {
        console.warn("Failed to fetch Coimbatore boundary", e);
      }
    })();
  }, []);

  // Poll reports periodically so new user reports appear without reload
  useEffect(() => {
    let mounted = true;
    const fetchReports = async () => {
      try {
        const rr = await fetch('/api/reports');
        const rj = await rr.json();
        if (mounted && rj && rj.data) setReports(rj.data as any[]);
      } catch (e) {
        console.warn('Failed to poll reports', e);
      }
    };
    const iv = setInterval(fetchReports, 10000); // every 10s
    return () => {
      mounted = false;
      clearInterval(iv);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (watchIdRef.current != null && navigator.geolocation) navigator.geolocation.clearWatch(watchIdRef.current);
    };
  }, []);

  const requestNotificationPermission = async () => {
    if (typeof Notification === "undefined") {
      setError("Browser does not support notifications");
      return;
    }
    try {
      const p = await Notification.requestPermission();
      setPermission(p);
      return p;
    } catch (e) {
      setError("Unable to request notification permission");
      return Notification.permission;
    }
  };

  const notifyZone = (zone: DangerZone, distMeters: number) => {
    const now = Date.now();
    const last = lastAlertRef.current[zone.id] || 0;
    if (now - last < ALERT_COOLDOWN) return;
    lastAlertRef.current[zone.id] = now;

    const message = `You are ${Math.round(distMeters)}m from ${zone.name}`;
    setAlerts((s) => [{ zoneId: zone.id, zoneName: zone.name, at: new Date().toLocaleTimeString() }, ...s].slice(0, 20));

    if (permission === "granted") {
      try {
        const n = new Notification(zone.name, { body: message, tag: `danger-${zone.id}` });
        setTimeout(() => n.close(), 7000);
      } catch (e) {
        console.warn("Notification failed", e);
      }
    }
  };

  const checkZonesAndNotify = (pos: { lat: number; lng: number }) => {
    if (!zones) return;
    for (const zone of zones) {
      const d = haversineDistanceMeters(pos, zone.center);
      if (d <= zone.radiusMeters) notifyZone(zone, d);
    }
  };

  const startWatching = async () => {
    setError(null);
    if (!navigator.geolocation) return setError("Geolocation not available");
    if (permission !== "granted") await requestNotificationPermission();

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPosition(p);
        setPositionAccuracy(pos.coords.accuracy ?? null);
        setPositionTimestamp(pos.timestamp ?? null);
        checkZonesAndNotify(p);
      },
      (err) => setError(err.message || "Unable to get location"),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
    watchIdRef.current = id as unknown as number;
    setWatching(true);
  };

  // clipboard/manual helpers removed per user request

  const stopWatching = () => {
    if (watchIdRef.current != null && navigator.geolocation) navigator.geolocation.clearWatch(watchIdRef.current);
    watchIdRef.current = null;
    setWatching(false);
  };

  const openDirections = (dest: { lat: number; lng: number }) => {
    if (!position) return;
    const src = `${position.lat},${position.lng}`;
    const dst = `${dest.lat},${dest.lng}`;
    const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(src)}&destination=${encodeURIComponent(dst)}&travelmode=walking`;
    window.open(url, "_blank");
  };

  const nearest = (() => {
    if (!position) return null;
    let best: { zone: DangerZone; dist: number } | null = null;
    for (const z of (zones || [])) {
      const d = haversineDistanceMeters(position, z.center);
      if (!best || d < best.dist) best = { zone: z, dist: d };
    }
    return best;
  })();

  const cityCenter = { lat: 11.0168, lng: 76.9558 };

  // Generate an approximate circular boundary polygon around the city center.
  // This is an approximation and should be replaced by authoritative GeoJSON for production.
  function generateCirclePolygon(lat: number, lng: number, radiusMeters: number, points = 64) {
    const coords: [number, number][] = [];
    const R = 6371000; // Earth radius meters
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const toDeg = (rad: number) => (rad * 180) / Math.PI;

    const latRad = toRad(lat);

    for (let i = 0; i < points; i++) {
      const theta = (i / points) * 2 * Math.PI;
      // destination point formula
      const dDivR = radiusMeters / R;
      const destLat = Math.asin(Math.sin(latRad) * Math.cos(dDivR) + Math.cos(latRad) * Math.sin(dDivR) * Math.cos(theta));
      const destLng = toRad(lng) + Math.atan2(
        Math.sin(theta) * Math.sin(dDivR) * Math.cos(latRad),
        Math.cos(dDivR) - Math.sin(latRad) * Math.sin(destLat)
      );
      coords.push([toDeg(destLat), toDeg(destLng)]);
    }
    return coords;
  }

  const COIMBATORE_BOUNDARY = generateCirclePolygon(cityCenter.lat, cityCenter.lng, 12000, 128);

  // compute bounds (southWest, northEast) from COIMBATORE_BOUNDARY polygon
  const coimbatoreBounds = (() => {
    let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
    for (const p of COIMBATORE_BOUNDARY) {
      const [lat, lng] = p;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
    return [[minLat, minLng], [maxLat, maxLng]] as [[number, number], [number, number]];
  })();

  return (
    <div className="min-h-[600px]">
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h1 className="text-2xl font-bold">Coimbatore — Real-time Danger Zones</h1>
            <p className="text-sm text-gray-600">Map shows sample danger zones (replace data with authoritative sources). Start monitoring to get alerts when you enter a zone.</p>
          </div>

          <div className="flex items-center gap-3">
            <button onClick={() => (watching ? stopWatching() : startWatching())} className={`px-4 py-2 rounded text-white ${watching ? "bg-red-500" : "bg-teal-600"}`}>
              {watching ? "Stop monitoring" : "Start monitoring"}
            </button>
            <button onClick={requestNotificationPermission} className="px-3 py-2 border rounded">Notify: {permission}</button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 bg-white rounded shadow overflow-hidden">
            <MapContainer center={[cityCenter.lat, cityCenter.lng]} zoom={13} style={{ height: 560, width: "100%" }} bounds={coimbatoreBounds} maxBounds={coimbatoreBounds} maxBoundsViscosity={0.8}>
              <SetMapRef mapRef={mapRef} />
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />

              {/* Approximate Coimbatore boundary */}
              <Polygon positions={COIMBATORE_BOUNDARY} pathOptions={{ color: "#6b21a8", weight: 3, dashArray: "6", fillOpacity: 0.03 }} />

              {(zones || []).map((z) => (
                <React.Fragment key={z.id}>
                  <Marker position={[z.center.lat, z.center.lng]}>
                    <Popup>
                      <div className="max-w-xs">
                        <strong>{z.name}</strong>
                        <p className="text-xs text-gray-600">{z.description}</p>
                      </div>
                    </Popup>
                  </Marker>
                  <Circle center={[z.center.lat, z.center.lng]} radius={z.radiusMeters} pathOptions={{ color: "#ff4d4f", fillOpacity: 0.07 }} />
                </React.Fragment>
              ))}

              {/* Render aggregated user reports (only show clusters with count >= 2) */}
              {(reports || []).filter(r => r.count >= 2).map((r: any, i: number) => {
                const topType = Object.entries(r.scamTypes || {}).sort((a: any, b: any) => (b[1] as number) - (a[1] as number))[0]?.[0] || 'Scam';
                return (
                  <React.Fragment key={`report-${i}`}>
                    <Marker position={[r.lat, r.lng]} icon={reportIcon}>
                      <Popup>
                        <div className="max-w-xs">
                          <strong>{topType}</strong>
                          <div className="text-xs text-gray-600">Reports: {r.count}</div>
                          <div className="text-xs text-gray-600">Last: {new Date(r.lastReported).toLocaleString()}</div>
                        </div>
                      </Popup>
                    </Marker>
                    <Circle center={[r.lat, r.lng]} radius={100} pathOptions={{ color: '#ef4444', fillOpacity: 0.06 }} />
                  </React.Fragment>
                );
              })}

              {/* Render administrative boundary if available */}
              {boundary && boundary.type && (boundary.type === "Polygon" || boundary.type === "MultiPolygon") && (
                (() => {
                  try {
                    if (boundary.type === "Polygon") {
                      return <Polygon positions={boundary.coordinates[0].map((c: any) => [c[1], c[0]])} pathOptions={{ color: "#6b21a8", weight: 3, dashArray: "6", fillOpacity: 0.03 }} />;
                    }
                    if (boundary.type === "MultiPolygon") {
                      return boundary.coordinates.map((poly: any, i: number) => (
                        <Polygon key={i} positions={poly[0].map((c: any) => [c[1], c[0]])} pathOptions={{ color: "#6b21a8", weight: 3, dashArray: "6", fillOpacity: 0.03 }} />
                      ));
                    }
                  } catch (e) {
                    console.warn("Boundary rendering failed", e);
                    return null;
                  }
                  return null;
                })()
              )}

              {position && (
                <>
                  <Marker position={[position.lat, position.lng]} icon={userIcon}>
                    <Popup>You are here</Popup>
                  </Marker>
                  {/* show reported accuracy as a faint circle */}
                  {positionAccuracy != null && (
                    <Circle center={[position.lat, position.lng]} radius={Math.max(1, positionAccuracy)} pathOptions={{ color: "#0ea5a4", fillOpacity: 0.06 }} />
                  )}
                  <Recenter position={position} />
                </>
              )}

              {/* removed blue connecting line to nearest zone as requested */}
            </MapContainer>
          </div>

          <div className="bg-white rounded shadow p-4">
            <h2 className="font-semibold">Status</h2>
            <div className="mt-2 text-sm">
              <div>Monitoring: <strong>{watching ? "ON" : "OFF"}</strong></div>
              <div>Permission: <strong>{permission}</strong></div>
              <div>Current: {position ? `${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}` : "—"}</div>
              <div>Accuracy: <strong>{positionAccuracy != null ? `${Math.round(positionAccuracy)} m` : "—"}</strong></div>
              <div>Timestamp: <strong>{positionTimestamp != null ? new Date(positionTimestamp).toLocaleString() : "—"}</strong></div>
              {/* compact status panel; debug/manual controls removed per user request */}
              <div className="mt-3">
                <h3 className="font-medium">Nearest zone</h3>
                {nearest ? (
                  <div className="text-sm mt-1">
                    <div className="font-medium">{nearest.zone.name}</div>
                    {nearest.dist <= nearest.zone.radiusMeters ? (
                      <div className="text-xs text-red-600">You are inside this zone</div>
                    ) : (
                      <div className="text-xs text-gray-600">You are {Math.round(nearest.dist)} m away from this zone</div>
                    )}
                    <div className="mt-2 flex gap-2">
                      <button className="px-3 py-1 border rounded" onClick={() => { mapRef.current?.flyTo([nearest.zone.center.lat, nearest.zone.center.lng], 15); }}>Center</button>
                    </div>
                  </div>
                ) : (
                  <div className="text-sm text-gray-500">No position yet.</div>
                )}
              </div>

              <div className="mt-4">
                <h3 className="font-medium">Recent alerts</h3>
                {alerts.length === 0 ? <div className="text-sm text-gray-500 mt-2">No alerts yet.</div> : (
                  <ul className="text-sm mt-2 space-y-1">
                    {alerts.map((a, i) => <li key={`${a.zoneId}-${i}`}>{a.zoneName} — {a.at}</li>)}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-gray-500">Note: This page uses the browser Geolocation API and requires the tab to be open. For background push notifications you must implement a Service Worker + Push subscription and a server push flow.</div>
      </div>
    </div>
  );
}
