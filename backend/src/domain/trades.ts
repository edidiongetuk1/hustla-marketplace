export interface Trade {
  id: string;
  name: string;
}

export const TRADES: Trade[] = [
  { id: "plumber", name: "Plumber" },
  { id: "electrician", name: "Electrician" },
  { id: "tailor", name: "Tailor" },
  { id: "mechanic", name: "Mechanic" },
  { id: "carpenter", name: "Carpenter" },
  { id: "painter", name: "Painter" },
  { id: "cleaner", name: "Cleaner" },
  { id: "ac-technician", name: "AC Technician" },
  { id: "generator-repair", name: "Generator Repair" },
  { id: "tiler", name: "Tiler" },
  { id: "hairdresser", name: "Hairdresser" },
  { id: "barber", name: "Barber" },
  { id: "other", name: "Others" },
];

export function getTrade(id: string | null | undefined): Trade | undefined {
  if (!id) return undefined;
  return TRADES.find((trade) => trade.id === id);
}

export function tradeName(tradeId: string): string {
  return getTrade(tradeId)?.name ?? tradeId;
}

export const TILE_COLORS = [
  "#c8f560",
  "#ffd23f",
  "#ff7a3d",
  "#4b6bfb",
  "#ff8fd8",
  "#7dd3fc",
  "#c4b5fd",
  "#6ee7b7",
];

export const AVATAR_COLORS = [
  "#c8f560",
  "#ffd23f",
  "#ff7a3d",
  "#ff8fd8",
  "#7dd3fc",
  "#c4b5fd",
  "#6ee7b7",
  "#fda4af",
];

export function pickAvatarColor(seed: number): string {
  return AVATAR_COLORS[Math.abs(seed) % AVATAR_COLORS.length];
}

export function pickTileColor(seed: number): string {
  return TILE_COLORS[Math.abs(seed) % TILE_COLORS.length];
}
