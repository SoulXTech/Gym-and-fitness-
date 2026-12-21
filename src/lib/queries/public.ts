import { hasDatabaseUrl, query, queryOne } from "@/db/pool";

export interface GymSettings {
  gym_name: string;
  tagline: string;
  address: string;
  phone: string;
  weekday_hours: string;
  sunday_hours: string;
  trial_days: number;
  access_rule: "block_expired" | "warn_only" | "grace_3d";
  face_liveness_required: boolean;
  face_min_confidence: number;
}

export interface PlanRecord {
  id: number;
  slug: string;
  name: string;
  price_inr: number;
  billing_label: string;
  duration_days: number;
  pt_sessions_included: number;
  freeze_days_allowed: number;
  features: string[];
  card_theme: "white" | "tangerine" | "violet";
  is_active: boolean;
  sort_order: number;
}

const FALLBACK_SETTINGS: GymSettings = {
  gym_name: "IronDesk Gym",
  tagline:
    "Coached strength training, friendly people and a front door that opens with a tap.",
  address: "42 Barbell Lane, Indiranagar, Bengaluru 560038",
  phone: "+91 98450 12345",
  weekday_hours: "5:30 am – 10 pm",
  sunday_hours: "7 am – 12 noon",
  trial_days: 3,
  access_rule: "block_expired",
  face_liveness_required: true,
  face_min_confidence: 0.82,
};

const FALLBACK_PLANS: PlanRecord[] = [
  {
    id: 1,
    slug: "monthly",
    name: "Monthly",
    price_inr: 1200,
    billing_label: "a month",
    duration_days: 30,
    pt_sessions_included: 0,
    freeze_days_allowed: 0,
    features: ["Full floor access", "Cancel any time"],
    card_theme: "white",
    is_active: true,
    sort_order: 1,
  },
  {
    id: 2,
    slug: "quarterly",
    name: "Quarterly",
    price_inr: 3000,
    billing_label: "for 3 months",
    duration_days: 90,
    pt_sessions_included: 2,
    freeze_days_allowed: 7,
    features: ["Full floor access", "2 training sessions"],
    card_theme: "tangerine",
    is_active: true,
    sort_order: 2,
  },
  {
    id: 3,
    slug: "yearly",
    name: "Yearly",
    price_inr: 9999,
    billing_label: "a year",
    duration_days: 365,
    pt_sessions_included: 8,
    freeze_days_allowed: 30,
    features: ["8 training sessions", "30-day freeze"],
    card_theme: "violet",
    is_active: true,
    sort_order: 3,
  },
];

export async function getPublicGymData(): Promise<{
  settings: GymSettings;
  plans: PlanRecord[];
}> {
  if (!hasDatabaseUrl()) {
    console.warn("DATABASE_URL is not configured; serving fallback landing data.");
    return { settings: FALLBACK_SETTINGS, plans: FALLBACK_PLANS };
  }

  try {
    const settings = await queryOne<GymSettings>(
      `SELECT gym_name, tagline, address, phone, weekday_hours, sunday_hours,
              trial_days, access_rule, face_liveness_required,
              face_min_confidence::float8 AS face_min_confidence
       FROM gym_settings WHERE id = 1`
    );

    const plans = await query<PlanRecord>(
      `SELECT id, slug, name, price_inr, billing_label, duration_days,
              pt_sessions_included, freeze_days_allowed, features, card_theme,
              is_active, sort_order
       FROM plans
       WHERE is_active = true
       ORDER BY sort_order ASC, id ASC`
    );

    return {
      settings: settings ?? FALLBACK_SETTINGS,
      plans: plans.length > 0 ? plans : FALLBACK_PLANS,
    };
  } catch (err) {
    console.error("Database unavailable on landing page:", err);
    return { settings: FALLBACK_SETTINGS, plans: FALLBACK_PLANS };
  }
}
