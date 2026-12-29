import type { Db } from "./adapter.js";
import { findArea, type AreaEntry } from "../domain/areas.js";
import { commissionFor, payoutFor } from "../domain/money.js";
import { TILE_COLORS } from "../domain/trades.js";
import type { PortfolioItem } from "../domain/types.js";

// Demo dataset. Mirrors the reference data the Hustla app was designed against so the
// three demo logins work out of the box:
//   customer 0802 222 0001 (Ada)   worker 0803 111 0001 (Emeka, plumber)
//   worker   0803 111 0003 (Aisha, tailor)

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

export async function seedIfEmpty(db: Db): Promise<boolean> {
  const row = await db.get<{ count: number }>("SELECT COUNT(*) AS count FROM users");
  if (row && row.count > 0) return false;

  await db.transaction(async (tx) => {
    const insertUser = "INSERT INTO users (id, name, email, phone, role, created_at) VALUES (?, ?, ?, ?, ?, ?)";
    await tx.run(insertUser, ["u_ada", "Adaeze Obi", "ada@hustla.test", "+2348022220001", "CUSTOMER", "2026-12-01T09:00:00.000Z"]);
    await tx.run(insertUser, ["u_w1", "Emeka Okafor", "emeka@hustla.test", "+2348031110001", "WORKER", "2026-08-12T09:00:00.000Z"]);
    await tx.run(insertUser, ["u_w3", "Aisha Bello", "aisha@hustla.test", "+2348031110003", "WORKER", "2026-06-21T09:00:00.000Z"]);

    const insertWorker = `INSERT INTO workers (
        id, user_id, name, trade_id, bio, area, lat, lng, rate_from, available, photo_url, avatar_color,
        portfolio, member_since, verification_status, verification_note, onboarding_complete, jobs_completed_base
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const insertReview = `INSERT INTO reviews (id, booking_id, worker_id, author_id, author_name, rating, comment, direction, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    let reviewSeq = 1;
    for (const [index, seed] of WORKER_SEEDS.entries()) {
      const area = resolveArea(seed.area);
      const latOffset = ((index % 5) - 2) * 0.0055;
      const lngOffset = ((index % 7) - 3) * 0.0065;
      const portfolio: PortfolioItem[] = seed.portfolio.map((label, i) => ({
        id: `${seed.id}_p${i + 1}`,
        url: null,
        label,
        color: TILE_COLORS[(index + i * 2) % TILE_COLORS.length],
      }));
      await tx.run(insertWorker, [
        seed.id,
        seed.userId ?? null,
        seed.name,
        seed.tradeId,
        seed.bio,
        area.name,
        area.lat + latOffset,
        area.lng + lngOffset,
        seed.rateFrom,
        seed.available,
        null,
        seed.avatarColor,
        JSON.stringify(portfolio),
        `${seed.memberSince}T09:00:00.000Z`,
        "VERIFIED",
        null,
        true,
        seed.jobsCompletedBase,
      ]);

      for (const [i, rating] of seed.reviewRatings.entries()) {
        const comment =
          rating >= 5
            ? HIGH_COMMENTS[(index * 3 + i) % HIGH_COMMENTS.length]
            : GOOD_COMMENTS[(index + i) % GOOD_COMMENTS.length];
        await tx.run(insertReview, [
          `rev_seed_${reviewSeq++}`,
          null,
          seed.id,
          `seed_cust_${i}`,
          REVIEWER_NAMES[(index * 5 + i * 2) % REVIEWER_NAMES.length],
          rating,
          comment,
          "CUSTOMER_TO_WORKER",
          isoDaysFromNow(-(7 + i * 11 + index), 12),
        ]);
      }
    }

    const insertBooking = `INSERT INTO bookings (
        id, reference, customer_id, customer_name, customer_phone, worker_id, description, area, address,
        scheduled_date, scheduled_time, customer_budget, agreed_price, status, created_at, updated_at,
        accepted_at, started_at, completed_at, paid_at, rated_at, declined_at, cancelled_at, disputed_at,
        cancel_reason, decline_reason, dispute_reason, payment_reference
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const bookingBase = {
      customerId: "u_ada",
      customerName: "Adaeze Obi",
      customerPhone: "+2348022220001",
      acceptedAt: null as string | null,
      startedAt: null as string | null,
      completedAt: null as string | null,
      paidAt: null as string | null,
      ratedAt: null as string | null,
      declinedAt: null as string | null,
      cancelledAt: null as string | null,
      disputedAt: null as string | null,
      cancelReason: null as string | null,
      declineReason: null as string | null,
      disputeReason: null as string | null,
      paymentReference: null as string | null,
    };
    const insertBookingRow = (b: typeof bookingBase & {
      id: string;
      reference: string;
      workerId: string;
      description: string;
      area: string;
      address: string;
      scheduledDate: string;
      scheduledTime: string;
      customerBudget: number | null;
      agreedPrice: number | null;
      status: string;
      createdAt: string;
      updatedAt: string;
    }) => {
      return tx.run(insertBooking, [
        b.id,
        b.reference,
        b.customerId,
        b.customerName,
        b.customerPhone,
        b.workerId,
        b.description,
        b.area,
        b.address,
        b.scheduledDate,
        b.scheduledTime,
        b.customerBudget,
        b.agreedPrice,
        b.status,
        b.createdAt,
        b.updatedAt,
        b.acceptedAt,
        b.startedAt,
        b.completedAt,
        b.paidAt,
        b.ratedAt,
        b.declinedAt,
        b.cancelledAt,
        b.disputedAt,
        b.cancelReason,
        b.declineReason,
        b.disputeReason,
        b.paymentReference,
      ]);
    };

    await insertBookingRow({
      ...bookingBase,
      id: "b_seed_1",
      reference: "HST-2041",
      workerId: "w1",
      description:
        "Kitchen sink pipe is leaking under the cabinet. Water pools on the floor whenever the tap runs.",
      area: "Surulere",
      address: "14 Bode Thomas Street, Surulere, Lagos",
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
    });

    await insertBookingRow({
      ...bookingBase,
      id: "b_seed_2",
      reference: "HST-2042",
      workerId: "w5",
      description:
        "Deep clean of a 2-bedroom flat before we move in. Kitchen, bathrooms and windows included.",
      area: "Lekki Phase 1",
      address: "7 Admiralty Way, Lekki Phase 1, Lagos",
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
    });

    await insertBookingRow({
      ...bookingBase,
      id: "b_seed_3",
      reference: "HST-2043",
      workerId: "w1",
      description: "Bathroom tap is dripping constantly and the toilet flush is weak.",
      area: "Surulere",
      address: "14 Bode Thomas Street, Surulere, Lagos",
      scheduledDate: dateOnlyFromNow(1),
      scheduledTime: "14:00",
      customerBudget: 5000,
      agreedPrice: null,
      status: "REQUESTED",
      createdAt: isoDaysFromNow(0, 8),
      updatedAt: isoDaysFromNow(0, 8),
    });

    await insertBookingRow({
      ...bookingBase,
      id: "b_seed_4",
      reference: "HST-2044",
      workerId: "w3",
      description:
        "Two office shirts need taking in at the waist, plus sleeves shortened on one of them.",
      area: "Yaba",
      address: "12 Herbert Macaulay Way, Yaba, Lagos",
      scheduledDate: dateOnlyFromNow(2),
      scheduledTime: "11:00",
      customerBudget: 4000,
      agreedPrice: null,
      status: "REQUESTED",
      createdAt: isoDaysFromNow(0, 9),
      updatedAt: isoDaysFromNow(0, 9),
    });

    await tx.run(insertReview, [
      `rev_seed_${reviewSeq++}`,
      "b_seed_2",
      "w5",
      "u_ada",
      "Adaeze Obi",
      5,
      "Fatima and her team left the flat spotless. Will use again for our shortlet.",
      "CUSTOMER_TO_WORKER",
      isoDaysFromNow(-10, 18),
    ]);
    await tx.run(insertReview, [
      `rev_seed_${reviewSeq++}`,
      "b_seed_2",
      "w5",
      "w5",
      "Fatima Yusuf",
      5,
      "Punctual, friendly and clear about what she wanted. Lovely customer.",
      "WORKER_TO_CUSTOMER",
      isoDaysFromNow(-10, 19),
    ]);

    const insertPayment = `INSERT INTO payments (reference, booking_id, amount, commission, payout, status, provider, created_at, paid_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    await tx.run(insertPayment, [
      "PAY-SEED-2041",
      "b_seed_1",
      12500,
      commissionFor(12500),
      payoutFor(12500),
      "paid",
      "seed",
      isoDaysFromNow(-4, 13),
      isoDaysFromNow(-4, 13),
    ]);
    await tx.run(insertPayment, [
      "PAY-SEED-2042",
      "b_seed_2",
      6000,
      commissionFor(6000),
      payoutFor(6000),
      "paid",
      "seed",
      isoDaysFromNow(-11, 10),
      isoDaysFromNow(-11, 10),
    ]);

    await tx.run("INSERT INTO counters (name, value) VALUES ('seq', 2045)");
  });
  return true;
}
