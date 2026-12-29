// Service areas Hustla covers: Nigerian cities, state capitals and major
// neighbourhoods with approximate centre coordinates. Workers pick one and
// customers search by any of them (or GPS), so the app is not tied to one city.

export interface AreaEntry {
  name: string;
  city: string;
  lat: number;
  lng: number;
  /** The main entry for a city/state when only the state or city name is typed. */
  main?: boolean;
}

export const AREAS: AreaEntry[] = [
  // Lagos
  { name: "Lagos", city: "Lagos", lat: 6.4541, lng: 3.3947, main: true },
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
  // FCT (Abuja)
  { name: "Abuja", city: "FCT", lat: 9.0765, lng: 7.4796, main: true },
  { name: "Wuse 2", city: "Abuja", lat: 9.0765, lng: 7.4796 },
  { name: "Wuse", city: "Abuja", lat: 9.0667, lng: 7.4667 },
  { name: "Garki", city: "Abuja", lat: 9.0333, lng: 7.4833 },
  { name: "Maitama", city: "Abuja", lat: 9.0833, lng: 7.5 },
  { name: "Gwarinpa", city: "Abuja", lat: 9.1167, lng: 7.4 },
  { name: "Kubwa", city: "Abuja", lat: 9.1578, lng: 7.3247 },
  { name: "Lugbe", city: "Abuja", lat: 8.9715, lng: 7.3615 },
  { name: "Nyanya", city: "Abuja", lat: 8.9986, lng: 7.5834 },
  // Rivers
  { name: "Port Harcourt", city: "Rivers", lat: 4.8156, lng: 7.0498, main: true },
  { name: "GRA Phase 2", city: "Port Harcourt", lat: 4.8156, lng: 7.0498 },
  { name: "Trans-Amadi", city: "Port Harcourt", lat: 4.8, lng: 7.02 },
  { name: "Rumuokoro", city: "Port Harcourt", lat: 4.88, lng: 6.98 },
  { name: "Eleme", city: "Rivers", lat: 4.7833, lng: 7.1167 },
  { name: "Bonny", city: "Rivers", lat: 4.4519, lng: 7.1731 },
  // Oyo
  { name: "Ibadan", city: "Oyo", lat: 7.3775, lng: 3.947, main: true },
  { name: "Bodija", city: "Ibadan", lat: 7.41, lng: 3.89 },
  { name: "Dugbe", city: "Ibadan", lat: 7.39, lng: 3.86 },
  { name: "Ogbomoso", city: "Oyo", lat: 8.1333, lng: 4.25 },
  // Abia
  { name: "Umuahia", city: "Abia", lat: 5.5249, lng: 7.4946, main: true },
  { name: "Aba", city: "Abia", lat: 5.1066, lng: 7.3667 },
  // Adamawa
  { name: "Yola", city: "Adamawa", lat: 9.2084, lng: 12.4808, main: true },
  { name: "Mubi", city: "Adamawa", lat: 10.2686, lng: 13.2695 },
  // Akwa Ibom
  { name: "Uyo", city: "Akwa Ibom", lat: 5.0378, lng: 7.9128, main: true },
  { name: "Eket", city: "Akwa Ibom", lat: 4.6425, lng: 7.9244 },
  { name: "Ikot Ekpene", city: "Akwa Ibom", lat: 5.1819, lng: 7.7147 },
  // Anambra
  { name: "Awka", city: "Anambra", lat: 6.2109, lng: 7.0744, main: true },
  { name: "Onitsha", city: "Anambra", lat: 6.1667, lng: 6.7833 },
  { name: "Nnewi", city: "Anambra", lat: 6.0167, lng: 6.9167 },
  // Bauchi
  { name: "Bauchi", city: "Bauchi", lat: 10.3106, lng: 9.8439, main: true },
  { name: "Azare", city: "Bauchi", lat: 11.675, lng: 10.191 },
  // Bayelsa
  { name: "Yenagoa", city: "Bayelsa", lat: 4.9267, lng: 6.2676, main: true },
  // Benue
  { name: "Makurdi", city: "Benue", lat: 7.7322, lng: 8.5391, main: true },
  { name: "Gboko", city: "Benue", lat: 7.3167, lng: 9.0 },
  { name: "Otukpo", city: "Benue", lat: 7.1667, lng: 8.1333 },
  // Borno
  { name: "Maiduguri", city: "Borno", lat: 11.8311, lng: 13.151, main: true },
  { name: "Biu", city: "Borno", lat: 10.611, lng: 12.194 },
  // Cross River
  { name: "Calabar", city: "Cross River", lat: 4.9757, lng: 8.3417, main: true },
  { name: "Ikom", city: "Cross River", lat: 5.9608, lng: 8.7083 },
  { name: "Ogoja", city: "Cross River", lat: 6.6579, lng: 8.7979 },
  // Delta
  { name: "Asaba", city: "Delta", lat: 6.1987, lng: 6.7297, main: true },
  { name: "Warri", city: "Delta", lat: 5.5157, lng: 5.7506 },
  { name: "Sapele", city: "Delta", lat: 5.8941, lng: 5.6765 },
  { name: "Ughelli", city: "Delta", lat: 5.4896, lng: 5.9647 },
  // Ebonyi
  { name: "Abakaliki", city: "Ebonyi", lat: 6.3249, lng: 8.1137, main: true },
  { name: "Afikpo", city: "Ebonyi", lat: 5.8924, lng: 7.9394 },
  // Edo
  { name: "Benin City", city: "Edo", lat: 6.3176, lng: 5.6145, main: true },
  { name: "Auchi", city: "Edo", lat: 7.0674, lng: 6.2633 },
  { name: "Ekpoma", city: "Edo", lat: 6.7433, lng: 6.1403 },
  // Ekiti
  { name: "Ado-Ekiti", city: "Ekiti", lat: 7.621, lng: 5.2214, main: true },
  { name: "Ikere-Ekiti", city: "Ekiti", lat: 7.4963, lng: 5.2319 },
  { name: "Ikole-Ekiti", city: "Ekiti", lat: 7.7939, lng: 5.5094 },
  // Enugu
  { name: "Enugu", city: "Enugu", lat: 6.4584, lng: 7.5464, main: true },
  { name: "Nsukka", city: "Enugu", lat: 6.8578, lng: 7.3958 },
  // Gombe
  { name: "Gombe", city: "Gombe", lat: 10.2897, lng: 11.1673, main: true },
  // Imo
  { name: "Owerri", city: "Imo", lat: 5.4836, lng: 7.0333, main: true },
  { name: "Orlu", city: "Imo", lat: 5.7957, lng: 7.0375 },
  // Jigawa
  { name: "Dutse", city: "Jigawa", lat: 11.7564, lng: 9.3386, main: true },
  { name: "Hadejia", city: "Jigawa", lat: 12.4508, lng: 10.0447 },
  // Kaduna
  { name: "Kaduna", city: "Kaduna", lat: 10.5105, lng: 7.4165, main: true },
  { name: "Zaria", city: "Kaduna", lat: 11.0855, lng: 7.7199 },
  { name: "Kafanchan", city: "Kaduna", lat: 9.5813, lng: 8.2926 },
  // Kano
  { name: "Kano", city: "Kano", lat: 12.0022, lng: 8.592, main: true },
  // Katsina
  { name: "Katsina", city: "Katsina", lat: 12.9908, lng: 7.6018, main: true },
  { name: "Daura", city: "Katsina", lat: 13.0368, lng: 8.3167 },
  { name: "Funtua", city: "Katsina", lat: 11.5234, lng: 7.3125 },
  // Kebbi
  { name: "Birnin Kebbi", city: "Kebbi", lat: 12.4539, lng: 4.1975, main: true },
  { name: "Argungu", city: "Kebbi", lat: 12.7448, lng: 4.5256 },
  // Kogi
  { name: "Lokoja", city: "Kogi", lat: 7.8023, lng: 6.7333, main: true },
  { name: "Okene", city: "Kogi", lat: 7.5507, lng: 6.2365 },
  { name: "Idah", city: "Kogi", lat: 7.1118, lng: 6.7386 },
  // Kwara
  { name: "Ilorin", city: "Kwara", lat: 8.4966, lng: 4.5421, main: true },
  { name: "Offa", city: "Kwara", lat: 8.1491, lng: 4.7207 },
  // Nasarawa
  { name: "Lafia", city: "Nasarawa", lat: 8.4939, lng: 8.5153, main: true },
  { name: "Keffi", city: "Nasarawa", lat: 8.8474, lng: 7.8736 },
  // Niger
  { name: "Minna", city: "Niger", lat: 9.6139, lng: 6.5569, main: true },
  { name: "Bida", city: "Niger", lat: 9.0833, lng: 6.0167 },
  { name: "Suleja", city: "Niger", lat: 9.1806, lng: 7.1794 },
  { name: "Kontagora", city: "Niger", lat: 10.4034, lng: 5.4686 },
  // Ogun
  { name: "Abeokuta", city: "Ogun", lat: 7.1557, lng: 3.3451, main: true },
  { name: "Sagamu", city: "Ogun", lat: 6.8485, lng: 3.6469 },
  { name: "Ijebu-Ode", city: "Ogun", lat: 6.8194, lng: 3.921 },
  { name: "Ota", city: "Ogun", lat: 6.6804, lng: 3.2352 },
  // Ondo
  { name: "Akure", city: "Ondo", lat: 7.2571, lng: 5.2058, main: true },
  { name: "Ondo City", city: "Ondo", lat: 7.0979, lng: 4.8396 },
  { name: "Owo", city: "Ondo", lat: 7.1962, lng: 5.5867 },
  // Osun
  { name: "Osogbo", city: "Osun", lat: 7.7821, lng: 4.5417, main: true },
  { name: "Ile-Ife", city: "Osun", lat: 7.4905, lng: 4.5521 },
  { name: "Ilesa", city: "Osun", lat: 7.6279, lng: 4.7417 },
  { name: "Ede", city: "Osun", lat: 7.7389, lng: 4.435 },
  // Plateau
  { name: "Jos", city: "Plateau", lat: 9.8965, lng: 8.8583, main: true },
  { name: "Bukuru", city: "Plateau", lat: 9.6, lng: 8.8667 },
  // Sokoto
  { name: "Sokoto", city: "Sokoto", lat: 13.0059, lng: 5.2476, main: true },
  // Taraba
  { name: "Jalingo", city: "Taraba", lat: 8.8921, lng: 11.3771, main: true },
  { name: "Wukari", city: "Taraba", lat: 7.8714, lng: 9.78 },
  // Yobe
  { name: "Damaturu", city: "Yobe", lat: 11.7463, lng: 11.9608, main: true },
  { name: "Potiskum", city: "Yobe", lat: 11.7139, lng: 11.0814 },
  { name: "Gashua", city: "Yobe", lat: 12.8737, lng: 11.0431 },
  // Zamfara
  { name: "Gusau", city: "Zamfara", lat: 12.1702, lng: 6.6641, main: true },
  { name: "Kaura Namoda", city: "Zamfara", lat: 12.6, lng: 6.5833 },
];

// Common short forms people type for a state.
const STATE_ALIASES: Record<string, string> = {
  fct: "FCT",
  "federal capital territory": "FCT",
  ph: "Rivers",
};

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function findArea(input: string | null | undefined): AreaEntry | null {
  if (!input) return null;
  const q = normalize(input).replace(/\bstate\b/g, "").replace(/\s+/g, " ").trim();
  if (!q) return null;

  const exact = AREAS.find((area) => normalize(area.name) === q);
  if (exact) return exact;

  const combined = AREAS.find((area) => normalize(`${area.name} ${area.city}`) === q);
  if (combined) return combined;

  // Typing a state (or a metro like "Port Harcourt"/"Ibadan") resolves to its main entry.
  const cityQuery = normalize(STATE_ALIASES[q] ?? q);
  const inCity = AREAS.filter((area) => normalize(area.city) === cityQuery);
  if (inCity.length > 0) {
    return inCity.find((area) => area.main) ?? (inCity.length === 1 ? inCity[0] : null);
  }

  const prefix = AREAS.filter((area) => normalize(area.name).startsWith(q));
  if (prefix.length === 1) return prefix[0];

  // "Calabar Municipal" -> Calabar: prefer the longest known name at the start.
  let best: AreaEntry | null = null;
  for (const area of AREAS) {
    const name = normalize(area.name);
    if (q.startsWith(`${name} `) && (!best || name.length > normalize(best.name).length)) {
      best = area;
    }
  }
  return best;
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
  return area.city === area.name ? area.name : `${area.name}, ${area.city}`;
}
