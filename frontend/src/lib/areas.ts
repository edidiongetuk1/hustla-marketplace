export interface AreaEntry {
  name: string;
  city: string;
  lat: number;
  lng: number;
}

export const AREAS: AreaEntry[] = [
  // Lagos
  { name: "Lekki Phase 1", city: "Lagos", lat: 6.4478, lng: 3.4723 },
  { name: "Victoria Island", city: "Lagos", lat: 6.4281, lng: 3.4219 },
  { name: "Ikoyi", city: "Lagos", lat: 6.452, lng: 3.435 },
  { name: "Lagos Island", city: "Lagos", lat: 6.455, lng: 3.395 },
  { name: "Yaba", city: "Lagos", lat: 6.5095, lng: 3.3711 },
  { name: "Surulere", city: "Lagos", lat: 6.4969, lng: 3.3481 },
  { name: "Ikeja", city: "Lagos", lat: 6.6018, lng: 3.3515 },
  { name: "Maryland", city: "Lagos", lat: 6.571, lng: 3.367 },
  { name: "Gbagada", city: "Lagos", lat: 6.5556, lng: 3.3836 },
  { name: "Magodo", city: "Lagos", lat: 6.62, lng: 3.37 },
  { name: "Ogba", city: "Lagos", lat: 6.61, lng: 3.34 },
  { name: "Ketu", city: "Lagos", lat: 6.595, lng: 3.385 },
  { name: "Ojota", city: "Lagos", lat: 6.58, lng: 3.38 },
  { name: "Ajah", city: "Lagos", lat: 6.4698, lng: 3.5852 },
  { name: "Festac", city: "Lagos", lat: 6.4642, lng: 3.2816 },
  { name: "Apapa", city: "Lagos", lat: 6.448, lng: 3.36 },
  { name: "Mushin", city: "Lagos", lat: 6.53, lng: 3.35 },
  { name: "Oshodi", city: "Lagos", lat: 6.555, lng: 3.34 },
  { name: "Agege", city: "Lagos", lat: 6.615, lng: 3.32 },
  { name: "Ikorodu", city: "Lagos", lat: 6.6194, lng: 3.5105 },
  // Abuja
  { name: "Wuse 2", city: "Abuja", lat: 9.0765, lng: 7.4796 },
  { name: "Wuse", city: "Abuja", lat: 9.0667, lng: 7.4667 },
  { name: "Garki", city: "Abuja", lat: 9.0333, lng: 7.4833 },
  { name: "Maitama", city: "Abuja", lat: 9.0833, lng: 7.5 },
  { name: "Gwarinpa", city: "Abuja", lat: 9.1167, lng: 7.4 },
  // Port Harcourt
  { name: "GRA Phase 2", city: "Port Harcourt", lat: 4.8156, lng: 7.0498 },
  { name: "Trans-Amadi", city: "Port Harcourt", lat: 4.8, lng: 7.02 },
  { name: "Rumuokoro", city: "Port Harcourt", lat: 4.88, lng: 6.98 },
  // Ibadan
  { name: "Bodija", city: "Ibadan", lat: 7.41, lng: 3.89 },
  { name: "Dugbe", city: "Ibadan", lat: 7.39, lng: 3.86 },
];

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function findArea(input: string | null | undefined): AreaEntry | null {
  if (!input) return null;
  const q = normalize(input);
  if (!q) return null;
  const exact = AREAS.find((area) => normalize(area.name) === q);
  if (exact) return exact;
  const qNoCity = q.replace(/\b(lagos|abuja|ph|port harcourt|ibadan)\b/g, "").trim();
  if (qNoCity) {
    const byName = AREAS.find((area) => normalize(area.name) === qNoCity);
    if (byName) return byName;
  }
  const partial = AREAS.filter((area) => {
    const name = normalize(area.name);
    return name.startsWith(q) || q.startsWith(name) || name.includes(q);
  });
  if (partial.length === 1) return partial[0];
  return null;
}

export function areaSuggestions(query: string): AreaEntry[] {
  const q = normalize(query);
  if (!q) return AREAS.slice(0, 8);
  return AREAS.filter((area) => {
    const haystack = normalize(`${area.name} ${area.city}`);
    return q.split(" ").every((part) => haystack.includes(part));
  }).slice(0, 8);
}

export function nearestArea(lat: number, lng: number): AreaEntry {
  let best = AREAS[0];
  let bestDist = Infinity;
  for (const area of AREAS) {
    const d = haversineKm(lat, lng, area.lat, area.lng);
    if (d < bestDist) {
      bestDist = d;
      best = area;
    }
  }
  return best;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function areaLabel(area: AreaEntry): string {
  return `${area.name}, ${area.city}`;
}
