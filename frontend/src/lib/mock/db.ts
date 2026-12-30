import { findArea, haversineKm, nearestArea, type AreaEntry } from "@/lib/areas";
import { AVATAR_COLORS, TILE_COLORS, getTrade } from "@/lib/trades";
import type {
  BookingStatus,
  PayoutAccount,
  PortfolioItem,
  Review,
  User,
  VerificationStatus,
  WaitlistPayload,
} from "@/lib/types";

export interface MockWorker {
  id: string;
  userId: string | null;
  name: string;
  tradeId: string;
  bio: string;
  area: string;
  lat: number;
  lng: number;
  rateFrom: number;
  available: boolean;
  photoUrl: string | null;
  avatarColor: string;
  portfolio: PortfolioItem[];
  memberSince: string;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  onboardingComplete: boolean;
  jobsCompletedBase: number;
  payout?: PayoutAccount | null;
}

export interface MockBooking {
  id: string;
  reference: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  workerId: string;
  description: string;
  area: string;
  address: string;
  lat?: number | null;
  lng?: number | null;
  scheduledDate: string;
  scheduledTime: string;
  customerBudget: number | null;
  agreedPrice: number | null;
  status: BookingStatus;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  paidAt: string | null;
  ratedAt: string | null;
  declinedAt: string | null;
  cancelledAt: string | null;
  disputedAt: string | null;
  cancelReason: string | null;
  declineReason: string | null;
  disputeReason: string | null;
  paymentReference: string | null;
}

export interface MockPayment {
  reference: string;
  bookingId: string;
  amount: number;
  status: "pending" | "paid";
  createdAt: string;
}

export interface MockDB {
  version: number;
  users: User[];
  workers: MockWorker[];
  bookings: MockBooking[];
  reviews: Review[];
  waitlist: Array<WaitlistPayload & { createdAt: string }>;
  payments: Record<string, MockPayment>;
  seq: number;
}

const DB_KEY = "hustla_mock_db_v4";
const DB_VERSION = 4;

const REVIEWER_NAMES = [
  "Chiamaka A.",
  "Bayo T.",
  "Ngozi K.",
  "Sadiq M.",
  "Funke O.",
  "Uche N.",
  "Halima B.",
  "Dapo F.",
  "Amara I.",
  "Kelechi U.",
  "Yetunde S.",
  "Bola A.",
  "Ifeanyi C.",
  "Rukayat A.",
  "Segun D.",
  "Adaobi N.",
];

const HIGH_COMMENTS = [
  "Arrived on time and fixed everything properly. Will book again.",
  "Very professional. Explained the problem and the price before starting.",
  "Clean work and fair price. Highly recommended.",
  "Came the same day I booked. Lifesaver!",
  "Polite, neat and really knows the craft. Five stars.",
  "The job was well done. No complaints at all.",
  "Honest about what was needed — didn't overcharge me.",
  "Great communication from start to finish. Thank you!",
];

const GOOD_COMMENTS = [
  "Good job overall, just finished a little later than planned.",
  "Solid work and friendly. Would use again.",
  "Did a good job. Had to call him back once but he sorted it quickly.",
  "Fair price and the work is holding up well.",
];

interface WorkerSeed {
  id: string;
  name: string;
  tradeId: string;
  area: string;
  rateFrom: number;
  available: boolean;
  jobsCompletedBase: number;
  memberSince: string;
  avatarColor: string;
  bio: string;
  portfolio: string[];
  reviewRatings: number[];
  userId?: string;
  phone?: string;
}

const WORKER_SEEDS: WorkerSeed[] = [
  {
    id: "w1",
    name: "Emeka Okafor",
    tradeId: "plumber",
    area: "Surulere",
    rateFrom: 8000,
    available: true,
    jobsCompletedBase: 58,
    memberSince: "2026-08-12",
    avatarColor: "#c8f560",
    bio: "Licensed plumber with 9 years on the tools. Burst pipes, leaks, water pumps and full bathroom fittings. Same-day emergency callouts across Surulere.",
    portfolio: ["Kitchen sink re-pipe", "Bathroom mixer install", "Water pump replacement"],
    reviewRatings: [5, 5, 5, 5, 4, 5, 5, 5, 5, 5, 5, 4, 5, 5],
    userId: "u_w1",
    phone: "+2348031110001",
  },
  {
    id: "w2",
    name: "Tunde Bakare",
    tradeId: "electrician",
    area: "Ikeja",
    rateFrom: 10000,
    available: true,
    jobsCompletedBase: 41,
    memberSince: "2026-07-03",
    avatarColor: "#ffd23f",
    bio: "Certified electrician. Wiring, sockets, DB boards, inverters and fault-finding. Safety first, no shortcuts.",
    portfolio: ["Full house rewiring", "Distribution board upgrade", "Security light install"],
    reviewRatings: [5, 5, 4, 5, 5, 5, 4, 5, 5, 5],
  },
  {
    id: "w3",
    name: "Aisha Bello",
    tradeId: "tailor",
    area: "Yaba",
    rateFrom: 5000,
    available: true,
    jobsCompletedBase: 80,
    memberSince: "2026-06-21",
    avatarColor: "#ff8fd8",
    bio: "Fashion designer and tailor with a shop in Yaba. Native wear, office wear, alterations and bridal. Ready in 3–5 days.",
    portfolio: ["Ankara two-piece", "Bridal aso-oke", "Office shirt batch"],
    reviewRatings: [5, 5, 5, 5, 5, 4, 5, 5, 5, 5, 5, 5],
    userId: "u_w3",
    phone: "+2348031110003",
  },
  {
    id: "w4",
    name: "Chinedu Nwosu",
    tradeId: "mechanic",
    area: "Mushin",
    rateFrom: 7000,
    available: true,
    jobsCompletedBase: 24,
    memberSince: "2026-09-02",
    avatarColor: "#c4b5fd",
    bio: "Auto mechanic for Toyota, Honda and Lexus. Diagnostics, brakes, suspension and engine work. I come to you or you come to my workshop in Mushin.",
    portfolio: ["Engine overhaul", "Brake service", "AC regas"],
    reviewRatings: [5, 4, 5, 4, 5, 4, 5, 5, 4, 5],
  },
  {
    id: "w5",
    name: "Fatima Yusuf",
    tradeId: "cleaner",
    area: "Lekki Phase 1",
    rateFrom: 6000,
    available: true,
    jobsCompletedBase: 33,
    memberSince: "2026-08-19",
    avatarColor: "#6ee7b7",
    bio: "Reliable home and office cleaning. Deep cleans, move-ins, post-party and weekly plans. I bring my own supplies.",
    portfolio: ["Post-construction deep clean", "Office weekly clean", "Move-out clean"],
    reviewRatings: [5, 5, 5, 4, 5, 5, 5, 5, 4],
  },
  {
    id: "w6",
    name: "Seyi Adeyemi",
    tradeId: "ac-technician",
    area: "Victoria Island",
    rateFrom: 12000,
    available: true,
    jobsCompletedBase: 27,
    memberSince: "2026-07-28",
    avatarColor: "#7dd3fc",
    bio: "Split and window AC installation, servicing, gas refill and repairs. Certified technician, serving the Island and Lekki.",
    portfolio: ["Split AC installation", "AC deep service", "Gas refill"],
    reviewRatings: [5, 5, 4, 5, 5, 5, 4, 5],
  },
  {
    id: "w7",
    name: "Musa Ibrahim",
    tradeId: "generator-repair",
    area: "Gbagada",
    rateFrom: 9000,
    available: false,
    jobsCompletedBase: 19,
    memberSince: "2026-08-05",
    avatarColor: "#fdba74",
    bio: "Generator repair and servicing — petrol and diesel. Fault-finding, carburettor cleaning, AVR and change-over switches.",
    portfolio: ["1.5kVA service", "Change-over wiring", "Fuel pump fix"],
    reviewRatings: [5, 4, 5, 4, 5, 4, 5],
  },
  {
    id: "w8",
    name: "Ngozi Eze",
    tradeId: "carpenter",
    area: "Gbagada",
    rateFrom: 15000,
    available: true,
    jobsCompletedBase: 15,
    memberSince: "2026-09-14",
    avatarColor: "#fde68a",
    bio: "Custom furniture and carpentry: wardrobes, TV consoles, kitchen cabinets, doors and repairs. Clean finishing guaranteed.",
    portfolio: ["Built-in wardrobe", "TV console", "Kitchen cabinet doors"],
    reviewRatings: [5, 5, 5, 5, 4, 5, 5, 5, 5, 5],
  },
  {
    id: "w9",
    name: "Kunle Adebayo",
    tradeId: "painter",
    area: "Yaba",
    rateFrom: 12000,
    available: true,
    jobsCompletedBase: 11,
    memberSince: "2026-10-01",
    avatarColor: "#ff7a3d",
    bio: "Screeding, emulsion and satin painting for homes and offices. Neat masking and clean edges. Free quote after inspection.",
    portfolio: ["3-bedroom repaint", "Feature wall", "Exterior screeding"],
    reviewRatings: [4, 5, 4, 5, 4, 5, 4, 5],
  },
  {
    id: "w10",
    name: "Blessing Okon",
    tradeId: "tiler",
    area: "Ajah",
    rateFrom: 14000,
    available: true,
    jobsCompletedBase: 20,
    memberSince: "2026-08-30",
    avatarColor: "#4b6bfb",
    bio: "Floor and wall tiling — porcelain, ceramic and marble. Bathroom waterproofing and grouting. Precise cuts, no hollow tiles.",
    portfolio: ["Bathroom wall tiles", "Living room porcelain", "Kitchen backsplash"],
    reviewRatings: [5, 4, 5, 5, 5, 4, 5, 5, 4, 5],
  },
  {
    id: "w11",
    name: "Ibrahim Suleiman",
    tradeId: "electrician",
    area: "Wuse 2",
    rateFrom: 11000,
    available: true,
    jobsCompletedBase: 23,
    memberSince: "2026-07-15",
    avatarColor: "#ffd23f",
    bio: "Electrician serving Abuja. House wiring, fault repairs, prepaid meter connections and inverter installation.",
    portfolio: ["Inverter installation", "Prepaid meter wiring", "Office socket repairs"],
    reviewRatings: [5, 5, 4, 5, 5, 5, 5, 4],
  },
  {
    id: "w12",
    name: "Grace Adamu",
    tradeId: "tailor",
    area: "Garki",
    rateFrom: 5500,
    available: true,
    jobsCompletedBase: 13,
    memberSince: "2026-09-22",
    avatarColor: "#ff8fd8",
    bio: "Tailor in Garki. Ready-to-wear, native styles, children's wear and quick alterations.",
    portfolio: ["Kaftan set", "Children's wear", "Trouser alterations"],
    reviewRatings: [5, 5, 4, 5, 4, 5, 5],
  },
  {
    id: "w13",
    name: "Tamuno Briggs",
    tradeId: "plumber",
    area: "GRA Phase 2",
    rateFrom: 7500,
    available: true,
    jobsCompletedBase: 10,
    memberSince: "2026-09-10",
    avatarColor: "#7dd3fc",
    bio: "Plumber in Port Harcourt. Leak repairs, tank and pump installation, toilet and bathroom fittings.",
    portfolio: ["Overhead tank install", "Toilet cistern fix", "Borehole pump"],
    reviewRatings: [4, 5, 5, 4, 5, 4, 5, 4],
  },
  {
    id: "w14",
    name: "Olumide Ojo",
    tradeId: "mechanic",
    area: "Bodija",
    rateFrom: 6500,
    available: true,
    jobsCompletedBase: 26,
    memberSince: "2026-07-20",
    avatarColor: "#c4b5fd",
    bio: "Mobile mechanic in Ibadan. Routine servicing, brakes, clutch and engine diagnostics. Home and office callouts welcome.",
    portfolio: ["Full servicing", "Clutch replacement", "Radiator repair"],
    reviewRatings: [5, 5, 4, 5, 5, 4, 5, 5, 5, 4],
  },
  {
    id: "w15",
    name: "Zainab Lawal",
    tradeId: "cleaner",
    area: "Maryland",
    rateFrom: 5500,
    available: true,
    jobsCompletedBase: 7,
    memberSince: "2026-10-12",
    avatarColor: "#6ee7b7",
    bio: "Detail cleaner for apartments and shortlets. Kitchens, bathrooms, windows and laundry. Flexible weekends.",
    portfolio: ["Shortlet turnover clean", "Apartment deep clean", "Window cleaning"],
    reviewRatings: [4, 4, 5, 4, 4],
  },
  {
    id: "w16",
    name: "Damilare Ajayi",
    tradeId: "painter",
    area: "Lekki Phase 1",
    rateFrom: 15000,
    available: true,
    jobsCompletedBase: 16,
    memberSince: "2026-08-08",
    avatarColor: "#ff7a3d",
    bio: "Premium painter for homes and estates. Screeding, textured finishes and waterproof coatings. On time and on budget.",
    portfolio: ["Duplex exterior", "Textured living room", "Pop ceiling repaint"],
    reviewRatings: [5, 5, 4, 5, 5, 5, 5, 4, 5],
  },
  {
    id: "w17",
    name: "Peter Idowu",
    tradeId: "plumber",
    area: "Ketu",
    rateFrom: 6000,
    available: true,
    jobsCompletedBase: 0,
    memberSince: "2026-12-20",
    avatarColor: "#c4b5fd",
    bio: "New on Hustla. Plumber for taps, leaks, toilets and pipe work. Fair prices and quick response around Ketu and Ojota.",
    portfolio: ["Tap replacement", "Pipe leak repair", "Sink installation"],
    reviewRatings: [],
  },
  {
    id: "w18",
    name: "Ekaette Effiong",
    tradeId: "hairdresser",
    area: "Calabar",
    rateFrom: 4000,
    available: true,
    jobsCompletedBase: 34,
    memberSince: "2026-07-11",
    avatarColor: "#fda4af",
    bio: "Hairdresser in Calabar. Braids, cornrows, weaves, wig installs and hair treatment at home or in my salon.",
    portfolio: ["Box braids", "Wig install and styling", "Cornrows with extensions"],
    reviewRatings: [5, 5, 5, 4, 5, 5, 5, 5, 4, 5, 5],
  },
  {
    id: "w19",
    name: "Yakubu Sani",
    tradeId: "barber",
    area: "Kano",
    rateFrom: 2500,
    available: true,
    jobsCompletedBase: 46,
    memberSince: "2026-06-14",
    avatarColor: "#93c5fd",
    bio: "Barber in Kano. Clean fades, beard trims, kids' cuts and home or office calls.",
    portfolio: ["Skin fade", "Beard shaping", "Kids' haircut"],
    reviewRatings: [5, 4, 5, 5, 5, 4, 5, 5, 5, 4, 5, 5],
  },
  {
    id: "w20",
    name: "Samuel Adeyemi",
    tradeId: "electrician",
    area: "Ibadan",
    rateFrom: 9000,
    available: true,
    jobsCompletedBase: 29,
    memberSince: "2026-08-01",
    avatarColor: "#ffd23f",
    bio: "Electrician in Ibadan. House wiring, socket repairs, change-over switches and solar inverter setups.",
    portfolio: ["Solar inverter setup", "House wiring", "Socket and switch repairs"],
    reviewRatings: [5, 5, 4, 5, 5, 5, 4, 5, 5],
  },
  {
    id: "w21",
    name: "Chukwudi Eze",
    tradeId: "plumber",
    area: "Port Harcourt",
    rateFrom: 8500,
    available: true,
    jobsCompletedBase: 31,
    memberSince: "2026-07-25",
    avatarColor: "#7dd3fc",
    bio: "Plumber in Port Harcourt. Borehole pumps, water tanks, leak repairs and bathroom fittings.",
    portfolio: ["Borehole pump install", "Water tank plumbing", "Bathroom fitting"],
    reviewRatings: [5, 5, 4, 5, 4, 5, 5, 5, 4, 5],
  },
  {
    id: "w22",
    name: "Fatima Abdullahi",
    tradeId: "tailor",
    area: "Abuja",
    rateFrom: 6000,
    available: true,
    jobsCompletedBase: 22,
    memberSince: "2026-08-17",
    avatarColor: "#ff8fd8",
    bio: "Tailor in Abuja. Traditional wear, office outfits, bridal and quick alterations.",
    portfolio: ["Native agbada", "Office wear set", "Bridal outfit"],
    reviewRatings: [5, 5, 5, 4, 5, 5, 5, 4, 5],
  },
  {
    id: "w23",
    name: "Emmanuel Effiong",
    tradeId: "other",
    area: "Calabar",
    rateFrom: 7000,
    available: true,
    jobsCompletedBase: 18,
    memberSince: "2026-09-05",
    avatarColor: "#c8f560",
    bio: "Welder and metal fabricator in Calabar. Gates, burglary bars, railings and repairs — plus general handyman jobs.",
    portfolio: ["Security gate", "Window burglary bars", "Stair railing"],
    reviewRatings: [5, 5, 4, 5, 5, 4, 5, 5],
  },
  {
    id: "w24",
    name: "Grace Nwosu",
    tradeId: "hairdresser",
    area: "Enugu",
    rateFrom: 3500,
    available: true,
    jobsCompletedBase: 12,
    memberSince: "2026-10-08",
    avatarColor: "#fda4af",
    bio: "Hairdresser in Enugu. Natural hair styling, braids, silk press and children's hair.",
    portfolio: ["Natural hair styling", "Silk press", "Kids' braids"],
    reviewRatings: [5, 4, 5, 5, 4, 5],
  },
];

function resolveArea(name: string): AreaEntry {
  return findArea(name) ?? { name, city: "Nigeria", lat: 9.0765, lng: 7.4796 };
}

function isoDaysFromNow(days: number, hour = 10): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function dateOnlyFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function createSeedDb(): MockDB {
  const users: User[] = [
    {
      id: "u_ada",
      name: "Adaeze Obi",
      email: "ada@hustla.test",
      phone: "+2348022220001",
      role: "CUSTOMER",
      createdAt: "2026-12-01T09:00:00.000Z",
    },
    {
      id: "u_w1",
      name: "Emeka Okafor",
      email: "emeka@hustla.test",
      phone: "+2348031110001",
      role: "WORKER",
      createdAt: "2026-08-12T09:00:00.000Z",
    },
    {
      id: "u_w3",
      name: "Aisha Bello",
      email: "aisha@hustla.test",
      phone: "+2348031110003",
      role: "WORKER",
      createdAt: "2026-06-21T09:00:00.000Z",
    },
  ];

  const workers: MockWorker[] = [];
  const reviews: Review[] = [];
  let reviewSeq = 1;

  WORKER_SEEDS.forEach((seed, index) => {
    const area = resolveArea(seed.area);
    const latOffset = ((index % 5) - 2) * 0.0055;
    const lngOffset = ((index % 7) - 3) * 0.0065;
    workers.push({
      id: seed.id,
      userId: seed.userId ?? null,
      name: seed.name,
      tradeId: seed.tradeId,
      bio: seed.bio,
      area: area.name,
      lat: area.lat + latOffset,
      lng: area.lng + lngOffset,
      rateFrom: seed.rateFrom,
      available: seed.available,
      photoUrl: null,
      avatarColor: seed.avatarColor,
      portfolio: seed.portfolio.map((label, i) => ({
        id: `${seed.id}_p${i + 1}`,
        url: null,
        label,
        color: TILE_COLORS[(index + i * 2) % TILE_COLORS.length],
      })),
      memberSince: `${seed.memberSince}T09:00:00.000Z`,
      verificationStatus: "VERIFIED",
      verificationNote: null,
      onboardingComplete: true,
      jobsCompletedBase: seed.jobsCompletedBase,
      payout: null,
    });

    seed.reviewRatings.forEach((rating, i) => {
      const comment =
        rating >= 5
          ? HIGH_COMMENTS[(index * 3 + i) % HIGH_COMMENTS.length]
          : GOOD_COMMENTS[(index + i) % GOOD_COMMENTS.length];
      reviews.push({
        id: `rev_seed_${reviewSeq++}`,
        bookingId: `b_seed_rev_${reviewSeq}`,
        workerId: seed.id,
        authorId: `seed_cust_${i}`,
        authorName: REVIEWER_NAMES[(index * 5 + i * 2) % REVIEWER_NAMES.length],
        rating,
        comment,
        direction: "CUSTOMER_TO_WORKER",
        createdAt: isoDaysFromNow(-(7 + i * 11 + index), 12),
      });
    });
  });

  const worker1 = workers.find((w) => w.id === "w1")!;
  const worker3 = workers.find((w) => w.id === "w3")!;
  const worker5 = workers.find((w) => w.id === "w5")!;

  const baseBooking = {
    customerId: "u_ada",
    customerName: "Adaeze Obi",
    customerPhone: "+2348022220001",
    acceptedAt: null,
    startedAt: null,
    completedAt: null,
    paidAt: null,
    ratedAt: null,
    declinedAt: null,
    cancelledAt: null,
    disputedAt: null,
    cancelReason: null,
    declineReason: null,
    disputeReason: null,
    paymentReference: null,
  } as const;

  const bookings: MockBooking[] = [
    {
      ...baseBooking,
      id: "b_seed_1",
      reference: "HST-2041",
      workerId: worker1.id,
      description:
        "Kitchen sink pipe is leaking under the cabinet. Water pools on the floor whenever the tap runs.",
      area: "Surulere",
      address: "14 Bode Thomas Street, Surulere, Lagos",
      lat: 6.5005,
      lng: 3.3587,
      scheduledDate: dateOnlyFromNow(-5),
      scheduledTime: "10:00",
      customerBudget: 12000,
      agreedPrice: 12500,
      status: "PAID",
      createdAt: isoDaysFromNow(-6, 9),
      updatedAt: isoDaysFromNow(-4, 13),
      acceptedAt: isoDaysFromNow(-6, 10),
      startedAt: isoDaysFromNow(-5, 10),
      completedAt: isoDaysFromNow(-5, 13),
      paidAt: isoDaysFromNow(-4, 13),
      paymentReference: "PAY-SEED-2041",
    },
    {
      ...baseBooking,
      id: "b_seed_2",
      reference: "HST-2042",
      workerId: worker5.id,
      description:
        "Deep clean of a 2-bedroom flat before we move in. Kitchen, bathrooms and windows included.",
      area: "Lekki Phase 1",
      address: "7 Admiralty Way, Lekki Phase 1, Lagos",
      lat: 6.4361,
      lng: 3.4746,
      scheduledDate: dateOnlyFromNow(-12),
      scheduledTime: "09:00",
      customerBudget: 6000,
      agreedPrice: 6000,
      status: "RATED",
      createdAt: isoDaysFromNow(-14, 9),
      updatedAt: isoDaysFromNow(-10, 18),
      acceptedAt: isoDaysFromNow(-14, 11),
      startedAt: isoDaysFromNow(-12, 9),
      completedAt: isoDaysFromNow(-12, 14),
      paidAt: isoDaysFromNow(-11, 10),
      ratedAt: isoDaysFromNow(-10, 18),
      paymentReference: "PAY-SEED-2042",
    },
    {
      ...baseBooking,
      id: "b_seed_3",
      reference: "HST-2043",
      workerId: worker1.id,
      description: "Bathroom tap is dripping constantly and the toilet flush is weak.",
      area: "Surulere",
      address: "14 Bode Thomas Street, Surulere, Lagos",
      lat: 6.5005,
      lng: 3.3587,
      scheduledDate: dateOnlyFromNow(1),
      scheduledTime: "14:00",
      customerBudget: 5000,
      agreedPrice: null,
      status: "REQUESTED",
      createdAt: isoDaysFromNow(0, 8),
      updatedAt: isoDaysFromNow(0, 8),
    },
    {
      ...baseBooking,
      id: "b_seed_4",
      reference: "HST-2044",
      workerId: worker3.id,
      description:
        "Two office shirts need taking in at the waist, plus sleeves shortened on one of them.",
      area: "Yaba",
      address: "12 Herbert Macaulay Way, Yaba, Lagos",
      lat: 6.5095,
      lng: 3.3711,
      scheduledDate: dateOnlyFromNow(2),
      scheduledTime: "11:00",
      customerBudget: 4000,
      agreedPrice: null,
      status: "REQUESTED",
      createdAt: isoDaysFromNow(0, 9),
      updatedAt: isoDaysFromNow(0, 9),
    },
  ];

  reviews.push(
    {
      id: `rev_seed_${reviewSeq++}`,
      bookingId: "b_seed_2",
      workerId: worker5.id,
      authorId: "u_ada",
      authorName: "Adaeze Obi",
      rating: 5,
      comment: "Fatima and her team left the flat spotless. Will use again for our shortlet.",
      direction: "CUSTOMER_TO_WORKER",
      createdAt: isoDaysFromNow(-10, 18),
    },
    {
      id: `rev_seed_${reviewSeq++}`,
      bookingId: "b_seed_2",
      workerId: worker5.id,
      authorId: worker5.id,
      authorName: "Fatima Yusuf",
      rating: 5,
      comment: "Punctual, friendly and clear about what she wanted. Lovely customer.",
      direction: "WORKER_TO_CUSTOMER",
      createdAt: isoDaysFromNow(-10, 19),
    }
  );

  return {
    version: DB_VERSION,
    users,
    workers,
    bookings,
    reviews,
    waitlist: [],
    payments: {
      "PAY-SEED-2041": {
        reference: "PAY-SEED-2041",
        bookingId: "b_seed_1",
        amount: 12500,
        status: "paid",
        createdAt: isoDaysFromNow(-4, 13),
      },
      "PAY-SEED-2042": {
        reference: "PAY-SEED-2042",
        bookingId: "b_seed_2",
        amount: 6000,
        status: "paid",
        createdAt: isoDaysFromNow(-11, 10),
      },
    },
    seq: 2045,
  };
}

let cache: MockDB | null = null;

export function getDb(): MockDB {
  if (cache) return cache;
  if (typeof window === "undefined") {
    cache = createSeedDb();
    return cache;
  }
  try {
    const raw = window.localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockDB;
      if (parsed && parsed.version === DB_VERSION) {
        cache = parsed;
        return cache;
      }
    }
  } catch {
    // corrupted storage — fall through to reseed
  }
  cache = createSeedDb();
  persist();
  return cache;
}

export function persist(): void {
  if (typeof window === "undefined" || !cache) return;
  try {
    window.localStorage.setItem(DB_KEY, JSON.stringify(cache));
  } catch {
    // Storage full (large uploaded images) — keep working from memory.
  }
}

export function resetDb(): void {
  cache = null;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(DB_KEY);
    } catch {
      // ignore
    }
  }
}

export function computeRating(
  db: MockDB,
  workerId: string
): { avg: number | null; count: number } {
  const mine = db.reviews.filter(
    (r) => r.workerId === workerId && r.direction === "CUSTOMER_TO_WORKER"
  );
  if (mine.length === 0) return { avg: null, count: 0 };
  const sum = mine.reduce((acc, r) => acc + r.rating, 0);
  return { avg: Math.round((sum / mine.length) * 10) / 10, count: mine.length };
}

export function computeJobsCompleted(db: MockDB, worker: MockWorker): number {
  const paid = db.bookings.filter((b) => b.workerId === worker.id && b.paidAt !== null).length;
  return worker.jobsCompletedBase + paid;
}

export function distanceTo(db: MockDB, worker: MockWorker, lat: number, lng: number): number {
  return Math.round(haversineKm(lat, lng, worker.lat, worker.lng) * 10) / 10;
}

export function tradeName(tradeId: string): string {
  return getTrade(tradeId)?.name ?? tradeId;
}

export function nearestAreaName(lat: number, lng: number): string {
  return nearestArea(lat, lng).name;
}

export function pickAvatarColor(seed: number): string {
  return AVATAR_COLORS[Math.abs(seed) % AVATAR_COLORS.length];
}

export function pickTileColor(seed: number): string {
  return TILE_COLORS[Math.abs(seed) % TILE_COLORS.length];
}
