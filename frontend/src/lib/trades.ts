import type { Trade } from "./types";

export const TRADES: Trade[] = [
  { id: "plumber", name: "Plumber", plural: "Plumbers", icon: "plumber", color: "#7dd3fc" },
  { id: "electrician", name: "Electrician", plural: "Electricians", icon: "electrician", color: "#ffd23f" },
  { id: "tailor", name: "Tailor", plural: "Tailors", icon: "tailor", color: "#ff8fd8" },
  { id: "mechanic", name: "Mechanic", plural: "Mechanics", icon: "mechanic", color: "#c4b5fd" },
  { id: "carpenter", name: "Carpenter", plural: "Carpenters", icon: "carpenter", color: "#fde68a" },
  { id: "painter", name: "Painter", plural: "Painters", icon: "painter", color: "#ff7a3d" },
  { id: "cleaner", name: "Cleaner", plural: "Cleaners", icon: "cleaner", color: "#6ee7b7" },
  { id: "ac-technician", name: "AC Technician", plural: "AC Technicians", icon: "ac", color: "#a5b4fc" },
  { id: "generator-repair", name: "Generator Repair", plural: "Generator Repairers", icon: "generator", color: "#fdba74" },
  { id: "tiler", name: "Tiler", plural: "Tilers", icon: "tiler", color: "#c8f560" },
  { id: "hairdresser", name: "Hairdresser", plural: "Hairdressers", icon: "hairdresser", color: "#fda4af" },
  { id: "barber", name: "Barber", plural: "Barbers", icon: "barber", color: "#93c5fd" },
  { id: "other", name: "Others", plural: "Others", icon: "other", color: "#e2e8f0" },
];

export function getTrade(id: string | null | undefined): Trade | undefined {
  if (!id) return undefined;
  return TRADES.find((trade) => trade.id === id);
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
