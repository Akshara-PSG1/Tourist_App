export type DangerZone = {
  id: string;
  name: string;
  center: { lat: number; lng: number };
  radiusMeters: number;
  category?: "crime" | "accident" | "landslide" | "overpricing" | "other";
  description?: string;
};
// Authoritative / news-derived danger zones for Coimbatore district.
// NOTE: Coordinates below are approximate centroids for the named areas and
// are intended as starting points for mapping and alerts. Radius values are
// conservative and can be tuned based on more precise GIS data.
export const DANGER_ZONES: DangerZone[] = [
  {
    id: "singanallur_range",
    name: "Singanallur range (Irugur / Pattanam)",
    center: { lat: 11.0010, lng: 77.0200 },
    radiusMeters: 4000,
    category: "crime",
    description: "Large, fast-growing area including Irugur and Pattanam reported as crime-prone due to policing challenges.",
  },
  {
    id: "coimbatore_airport_brindhavan",
    name: "Areas near Coimbatore Airport (Brindhavan Nagar / SIHS Colony)",
    center: { lat: 11.0305, lng: 77.0435 },
    radiusMeters: 1200,
    category: "crime",
    description: "Deserted stretches near the airport identified in reports as having low patrolling and lighting; flagged for intensified patrolling.",
  },
  {
    id: "ukkadam",
    name: "Ukkadam",
    center: { lat: 10.9955, lng: 76.9625 },
    radiusMeters: 800,
    category: "crime",
    description: "Ukkadam (South Division) — historically variable crime patterns; included for completeness and monitoring.",
  },
  {
    id: "podanur",
    name: "Podanur",
    center: { lat: 10.9950, lng: 76.9370 },
    radiusMeters: 800,
    category: "crime",
    description: "Podanur area — included as a known city area with varying patterns.",
  },
  {
    id: "valparai_taluk",
    name: "Valparai Taluk (landslide-prone)",
    center: { lat: 10.3275, lng: 76.9420 },
    radiusMeters: 18000,
    category: "landslide",
    description: "Valparai taluk: highly susceptible to landslides due to steep slopes and high rainfall; large-area advisory.",
  },
  {
    id: "pollachi_valparai_ghat",
    name: "Pollachi–Valparai Ghat Road (Aliyar to Valparai)",
    center: { lat: 10.4810, lng: 76.8610 },
    radiusMeters: 6000,
    category: "landslide",
    description: "Ghat road with multiple landslip-prone spots identified by geological surveys along the Aliyar–Valparai section.",
  },
  {
    id: "idathukarai_sholayar",
    name: "Idathukarai (near Sholayar Reservoir)",
    center: { lat: 10.3100, lng: 76.7480 },
    radiusMeters: 2000,
    category: "landslide",
    description: "Area near Sholayar Reservoir where a 2024 landslide highlighted local vulnerability.",
  },
  {
    id: "geddai_marappalam",
    name: "Geddai and Marappalam (hillside risk locations)",
    center: { lat: 10.3600, lng: 76.7800 },
    radiusMeters: 3000,
    category: "landslide",
    description: "Historic landslide-prone hillside locations with records of past major events.",
  },
  {
    id: "kothagiri_mettupalayam_ghat",
    name: "Kothagiri–Mettupalayam ghat region",
    center: { lat: 11.3200, lng: 76.8800 },
    radiusMeters: 15000,
    category: "landslide",
    description: "Ghat terrain bordering Nilgiris — vulnerable due to steep slopes; monitor ghat sections for landslide risk.",
  }
];

// Keep the type exported for other modules
// (DangerZone type already exported above.)
