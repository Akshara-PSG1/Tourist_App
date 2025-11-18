"use client";
import React, { useState, useEffect, useRef } from "react";
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

// fix default icon paths when using leaflet in Next.js client components
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const ReportScam = () => {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    scamType: "",
    description: "",
    location: "",
    date: "",
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const [submitting, setSubmitting] = useState(false);
  const [geoHint, setGeoHint] = useState<string | null>(null);
  const [selectedPos, setSelectedPos] = useState<{ lat: number; lng: number } | null>(null);
  const mapRef = useRef<any>(null);
  const geoDebounceRef = useRef<any>(null);

  // dynamically load leaflet CSS in client component to avoid TypeScript side-effect import error
  useEffect(() => {
    // inject leaflet CSS from CDN to avoid TS side-effect import issues
    try {
      const href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      if (!document.querySelector(`link[href="${href}"]`)) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        document.head.appendChild(link);
      }
    } catch (e) {
      // ignore
    }
  }, []);

  // small helper component: attach click handler to map and forward clicks
  function LocationPicker() {
    const map = useMapEvents({
      click(e) {
        setSelectedPos({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    });
    // expose map instance to parent via ref
    useEffect(() => {
      mapRef.current = map;
    }, [map]);
    return null;
  }

  const geocode = async (q: string) => {
    try {
      // restrict Nominatim search to Coimbatore using viewbox + bounded=1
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
        return { lat: parseFloat(j[0].lat), lng: parseFloat(j[0].lon) };
      }
    } catch (e) {
      console.warn('geocode failed', e);
    }
    return null;
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    (async () => {
      setSubmitting(true);
      setGeoHint(null);
      try {
        // prefer user-picked coordinates if available
        let coords = null;
        if (selectedPos) {
          coords = selectedPos;
          setGeoHint(`Selected: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`);
        } else if (formData.location) {
          // fallback to geocoding attempts
          coords = await geocode(formData.location);
          if (!coords) coords = await geocode(`${formData.location}, Coimbatore, India`);
          if (coords) setGeoHint(`Geocoded: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`);
          else setGeoHint('Unable to geocode location automatically.');
        }

        const payload: any = { ...formData };
        if (coords) {
          payload.lat = coords.lat;
          payload.lng = coords.lng;
        }

        const res = await fetch('/api/report-scam', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const j = await res.json();
        if (j?.ok) {
          alert('Report submitted — thank you.');
        } else {
          alert('Failed to submit report.');
        }
      } catch (e) {
        console.error(e);
        alert('Failed to submit report.');
      } finally {
        setSubmitting(false);
        setFormData({ name: '', email: '', scamType: '', description: '', location: '', date: '' });
        setSelectedPos(null);
      }
    })();
  };

  // auto-find typed location with debounce
  useEffect(() => {
    if (!formData.location || formData.location.trim().length < 3) return;
    // clear previous timer
    if (geoDebounceRef.current) clearTimeout(geoDebounceRef.current);
    geoDebounceRef.current = setTimeout(async () => {
      setGeoHint('Searching...');
      const q = formData.location;
      const c = await geocode(q) || await geocode(`${q}, Coimbatore, India`);
      if (c) {
        setSelectedPos({ lat: c.lat, lng: c.lng });
        setGeoHint(`Found: ${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`);
        try { mapRef.current?.setView([c.lat, c.lng], 15); } catch {}
      } else {
        setGeoHint('Location not found');
      }
    }, 800);

    return () => {
      if (geoDebounceRef.current) clearTimeout(geoDebounceRef.current);
    };
  }, [formData.location]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-100 via-gray-200 to-gray-300 flex items-center justify-center p-6">
      <div className="bg-red-500 shadow-xl rounded-lg p-8 max-w-xl w-full">
        <h1 className="text-3xl font-bold text-white text-center mb-8">Report a Scam</h1>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Name */}
          <div>
            <label className="block text-white font-semibold mb-2">Your Name</label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              required
              className="w-full p-3 rounded-lg border border-red-300 focus:outline-none focus:ring-2 focus:ring-red-600"
              placeholder="Enter your name"
            />
          </div>

          {/* Email */}
          <div>
            <label className="block text-white font-semibold mb-2">Email Address</label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              required
              className="w-full p-3 rounded-lg border border-red-300 focus:outline-none focus:ring-2 focus:ring-red-600"
              placeholder="Enter your email"
            />
          </div>

          {/* Scam Type */}
          <div>
            <label className="block text-white font-semibold mb-2">Type of Scam</label>
            <select
              name="scamType"
              value={formData.scamType}
              onChange={handleChange}
              required
              className="w-full p-3 rounded-lg border border-red-300 focus:outline-none focus:ring-2 focus:ring-red-600"
            >
              <option value="" disabled>Select Scam Type</option>
              <option value="Taxi Overcharging">Taxi Overcharging</option>
              <option value="Fake Products">Fake Products</option>
              <option value="Tour Guide Scam">Tour Guide Scam</option>
              <option value="Restaurant Scam">Restaurant Scam</option>
              <option value="Other">Other</option>
            </select>
          </div>

          {/* Description */}
          <div>
            <label className="block text-white font-semibold mb-2">Description</label>
            <textarea
              name="description"
              value={formData.description}
              onChange={handleChange}
              required
              className="w-full p-3 h-32 rounded-lg border border-red-300 focus:outline-none focus:ring-2 focus:ring-red-600"
              placeholder="Describe the scam in detail"
            />
          </div>

          {/* Location */}
          <div>
            <label className="block text-white font-semibold mb-2">Location</label>
            <input
              type="text"
              name="location"
              value={formData.location}
              onChange={handleChange}
              required
              className="w-full p-3 rounded-lg border border-red-300 focus:outline-none focus:ring-2 focus:ring-red-600"
              placeholder="Enter the location where the scam occurred"
            />
            <div className="mt-3">
              <div className="text-white text-sm mb-2">Or tap the map to pick exact location:</div>
              <div className="flex gap-2 mb-2">
                <button type="button" onClick={async () => {
                  if (!formData.location) return setGeoHint('Enter a location to find on map');
                  setGeoHint('Searching...');
                  const c = await geocode(formData.location) || await geocode(`${formData.location}, Coimbatore, India`);
                  if (c) {
                    setSelectedPos({ lat: c.lat, lng: c.lng });
                    setGeoHint(`Found: ${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`);
                    if (mapRef.current) mapRef.current.setView([c.lat, c.lng], 15);
                  } else {
                    setGeoHint('Location not found');
                  }
                }} className="px-3 py-1 rounded bg-white text-red-600 text-sm">Find on map</button>
                <div className="text-xs text-white pt-2">(or click the map)</div>
              </div>
              <div className="h-48 w-full rounded overflow-hidden border">
                {/* bounds for Coimbatore (approx 12km radius around city center) */}
                <MapContainer
                  center={[11.0168, 76.9558]}
                  zoom={13}
                  style={{ height: '100%', width: '100%' }}
                  bounds={((): [[number, number], [number, number]] => {
                    const lat = 11.0168;
                    const lng = 76.9558;
                    const R = 6371000;
                    const radius = 12000; // meters
                    const toRad = (d: number) => (d * Math.PI) / 180;
                    const toDeg = (r: number) => (r * 180) / Math.PI;
                    const latRad = toRad(lat);
                    const dLat = radius / R;
                    const dLng = radius / (R * Math.cos(latRad));
                    const deltaLat = toDeg(dLat);
                    const deltaLng = toDeg(dLng);
                    return [[lat - deltaLat, lng - deltaLng], [lat + deltaLat, lng + deltaLng]];
                  })()}
                  maxBounds={((): [[number, number], [number, number]] => {
                    const lat = 11.0168;
                    const lng = 76.9558;
                    const R = 6371000;
                    const radius = 12000; // meters
                    const toRad = (d: number) => (d * Math.PI) / 180;
                    const toDeg = (r: number) => (r * 180) / Math.PI;
                    const latRad = toRad(lat);
                    const dLat = radius / R;
                    const dLng = radius / (R * Math.cos(latRad));
                    const deltaLat = toDeg(dLat);
                    const deltaLng = toDeg(dLng);
                    return [[lat - deltaLat, lng - deltaLng], [lat + deltaLat, lng + deltaLng]];
                  })()}
                  maxBoundsViscosity={0.8}
                >
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  <LocationPicker />
                  {selectedPos && <Marker position={[selectedPos.lat, selectedPos.lng]} />}
                </MapContainer>
              </div>
              <div className="mt-2 text-xs text-white">
                {selectedPos ? (
                  <div>Selected: {selectedPos.lat.toFixed(5)}, {selectedPos.lng.toFixed(5)} <button type="button" onClick={() => setSelectedPos(null)} className="ml-2 underline">Clear</button></div>
                ) : (
                  <div>No point selected.</div>
                )}
                {geoHint && <div className="mt-1">{geoHint}</div>}
              </div>
            </div>
          </div>

          {/* Date */}
          <div>
            <label className="block text-white font-semibold mb-2">Date of Incident</label>
            <input
              type="date"
              name="date"
              value={formData.date}
              onChange={handleChange}
              required
              className="w-full p-3 rounded-lg border border-red-300 focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            className="w-full bg-gray-100 hover:bg-gray-200 text-red-500 font-bold py-3 px-6 rounded-lg shadow-lg transition-all duration-300"
          >
            Submit 
          </button>
        </form>
      </div>
    </div>
  );
};

export default ReportScam;
