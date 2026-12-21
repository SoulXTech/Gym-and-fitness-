import fs from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnvLocal();

import { createHash } from "node:crypto";
import { getPool, withTransaction } from "./pool";
import { runSchemaSetup } from "./setup";
import { hashPassword } from "../lib/auth/password";
import {
  encryptFaceTemplate,
  generateDeterministicDemoDescriptor,
} from "../lib/hardware/face/crypto";

function daysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function isoDateTimeDaysAgo(daysAgo: number, hour: number, minute: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export async function seedDatabase() {
  await runSchemaSetup();

  const existing = await getPool().query("SELECT COUNT(*)::int AS cnt FROM users");
  if ((existing.rows[0]?.cnt ?? 0) > 0) {
    console.log("Database already seeded, skipping duplicate seed.");
    return;
  }

  const demoPassHash = hashPassword("irondesk123");
  const readerKey =
    process.env.NETWORK_READER_DEFAULT_KEY || "irondesk-reader-key-2026";

  await withTransaction(async (client) => {
    // 1. Gym Settings
    await client.query(
      `INSERT INTO gym_settings (
        id, gym_name, tagline, address, phone, weekday_hours, sunday_hours,
        trial_days, access_rule, face_liveness_required, face_min_confidence
      ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        "IronDesk Gym",
        "Coached strength training, friendly people and a front door that opens with a tap.",
        "42 Barbell Lane, Indiranagar, Bengaluru 560038",
        "+91 98450 12345",
        "5:30 am – 10 pm",
        "7 am – 12 noon",
        3,
        "block_expired",
        true,
        0.82,
      ]
    );

    // 2. Membership Plans
    const monthlyPlan = (
      await client.query(
        `INSERT INTO plans (slug, name, price_inr, billing_label, duration_days, pt_sessions_included, freeze_days_allowed, features, card_theme, is_active, sort_order)
         VALUES ('monthly', 'Monthly', 1200, 'a month', 30, 0, 0, $1, 'white', true, 1)
         RETURNING id`,
        [["Full floor access", "Cancel any time"]]
      )
    ).rows[0].id as number;

    const quarterlyPlan = (
      await client.query(
        `INSERT INTO plans (slug, name, price_inr, billing_label, duration_days, pt_sessions_included, freeze_days_allowed, features, card_theme, is_active, sort_order)
         VALUES ('quarterly', 'Quarterly', 3000, 'for 3 months', 90, 2, 7, $1, 'tangerine', true, 2)
         RETURNING id`,
        [["Full floor access", "2 training sessions"]]
      )
    ).rows[0].id as number;

    const yearlyPlan = (
      await client.query(
        `INSERT INTO plans (slug, name, price_inr, billing_label, duration_days, pt_sessions_included, freeze_days_allowed, features, card_theme, is_active, sort_order)
         VALUES ('yearly', 'Yearly', 9999, 'a year', 365, 8, 30, $1, 'violet', true, 3)
         RETURNING id`,
        [["8 training sessions", "30-day freeze"]]
      )
    ).rows[0].id as number;

    // 3. Hardware Devices
    const gateDeviceId = (
      await client.query(
        `INSERT INTO hardware_devices (name, device_type, location, endpoint_or_port, api_key_hash, is_active, last_heartbeat_at)
         VALUES ('Main Turnstile Reader', 'network_reader', 'Front Entrance', '/api/hardware/nfc/network-event', $1, true, NOW())
         RETURNING id`,
        [sha256Hex(readerKey)]
      )
    ).rows[0].id as string;

    await client.query(
      `INSERT INTO hardware_devices (name, device_type, location, endpoint_or_port, is_active, last_heartbeat_at)
       VALUES
         ('Front Desk USB Scanner', 'usb_hid', 'Reception Desk', 'USB-HID Keyboard Wedge', true, NOW()),
         ('Android Door Tablet', 'web_nfc', 'Side Entrance', 'Web NFC NDEFReader', true, NOW()),
         ('Lobby Face Kiosk', 'face_kiosk', 'Main Lobby', 'Webcam + Liveness v1', true, NOW())`
    );

    // 4. Staff Accounts (5 total)
    const insertUser = async (
      fullName: string,
      email: string,
      phone: string,
      role: "admin" | "front_desk" | "trainer" | "member"
    ): Promise<string> => {
      const res = await client.query(
        `INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
         VALUES ($1, $2, $3, $4, $5, true) RETURNING id`,
        [fullName, email, phone, demoPassHash, role]
      );
      return res.rows[0].id as string;
    };

    const adminId = await insertUser("Meera Nair", "owner@irondesk.gym", "9845010001", "admin");
    await client.query(
      `INSERT INTO staff_permissions (user_id, can_register_members, can_log_payments, can_freeze_renew, can_enroll_hardware, can_manage_trials, can_override_access, can_manage_plans, can_manage_staff, specialty, shift_label)
       VALUES ($1, true, true, true, true, true, true, true, true, 'Gym Owner', 'All shifts')`,
      [adminId]
    );

    const frontDeskId = await insertUser("Maya Rao", "desk@irondesk.gym", "9845010002", "front_desk");
    await client.query(
      `INSERT INTO staff_permissions (user_id, can_register_members, can_log_payments, can_freeze_renew, can_enroll_hardware, can_manage_trials, can_override_access, can_manage_plans, can_manage_staff, specialty, shift_label)
       VALUES ($1, true, true, true, true, true, false, false, false, 'Morning Front Desk', '5:30 am – 2:00 pm')`,
      [frontDeskId]
    );

    const frontDeskEveningId = await insertUser("Rohan Deshmukh", "rohan@irondesk.gym", "9845010005", "front_desk");
    await client.query(
      `INSERT INTO staff_permissions (user_id, can_register_members, can_log_payments, can_freeze_renew, can_enroll_hardware, can_manage_trials, can_override_access, can_manage_plans, can_manage_staff, specialty, shift_label)
       VALUES ($1, true, true, true, true, true, false, false, false, 'Evening Front Desk', '2:00 pm – 10:00 pm')`,
      [frontDeskEveningId]
    );

    const trainerVikramId = await insertUser("Coach Vikram", "vikram@irondesk.gym", "9845010003", "trainer");
    await client.query(
      `INSERT INTO staff_permissions (user_id, specialty, shift_label)
       VALUES ($1, 'Barbell Strength & Powerlifting', '5:30 am – 1:30 pm')`,
      [trainerVikramId]
    );

    const trainerKavyaId = await insertUser("Coach Kavya", "kavya@irondesk.gym", "9845010004", "trainer");
    await client.query(
      `INSERT INTO staff_permissions (user_id, specialty, shift_label)
       VALUES ($1, 'Kettlebell Conditioning & Mobility', '2:00 pm – 10:00 pm')`,
      [trainerKavyaId]
    );

    // Trainer NFC + Face credentials
    await client.query(
      `INSERT INTO nfc_credentials (user_id, card_uid, label, reader_type, enrolled_by)
       VALUES
         ($1, 'NFC-TRN-001', 'Coach Vikram Staff Tag', 'usb_hid', $3),
         ($2, 'NFC-TRN-002', 'Coach Kavya Staff Tag', 'usb_hid', $3),
         ($4, 'NFC-DSK-001', 'Maya Desk Keyfob', 'usb_hid', $3)`,
      [trainerVikramId, trainerKavyaId, adminId, frontDeskId]
    );

    await client.query(
      `INSERT INTO biometric_profiles (user_id, consent_given, consent_at, encrypted_template, liveness_verified, enrolled_by)
       VALUES ($1, true, NOW(), $2, true, $3)`,
      [
        trainerVikramId,
        encryptFaceTemplate(generateDeterministicDemoDescriptor("face-coach-vikram")),
        adminId,
      ]
    );

    // Trainer Vikram clocked in today at 5:28 am
    await client.query(
      `INSERT INTO attendance_logs (user_id, actor_role, direction, method, device_id, recorded_at)
       VALUES ($1, 'trainer', 'in', 'face', $2, $3)`,
      [trainerVikramId, gateDeviceId, isoDateTimeDaysAgo(0, 5, 28)]
    );

    // 5. Members
    const membersSpec = [
      {
        name: "Ravi S.",
        email: "ravi@irondesk.gym",
        phone: "9845020001",
        age: 29,
        goal: "Strength",
        trainerId: trainerVikramId,
        planId: quarterlyPlan,
        status: "active" as const,
        startsAt: daysFromNow(-35),
        expiresAt: "2027-02-14",
        ptTotal: 8,
        ptUsed: 5,
        nfc: "NFC-MEM-1001",
        faceSeed: "face-ravi-sharma",
      },
      {
        name: "Neha D.",
        email: "neha@irondesk.gym",
        phone: "9845020002",
        age: 26,
        goal: "Conditioning",
        trainerId: trainerVikramId,
        planId: monthlyPlan,
        status: "active" as const,
        startsAt: daysFromNow(-12),
        expiresAt: daysFromNow(18),
        ptTotal: 2,
        ptUsed: 1,
        nfc: "NFC-MEM-1002",
        faceSeed: "face-neha-desai",
      },
      {
        name: "Priya M.",
        email: "priya@irondesk.gym",
        phone: "9845020003",
        age: 31,
        goal: "Strength & Core",
        trainerId: trainerKavyaId,
        planId: monthlyPlan,
        status: "expired" as const,
        startsAt: daysFromNow(-33),
        expiresAt: "2026-12-18",
        ptTotal: 0,
        ptUsed: 0,
        nfc: "NFC-MEM-1003",
        faceSeed: null,
      },
      {
        name: "Amit K.",
        email: "amit@irondesk.gym",
        phone: "9845020004",
        age: 34,
        goal: "Fat Loss",
        trainerId: trainerKavyaId,
        planId: monthlyPlan,
        status: "expired" as const,
        startsAt: daysFromNow(-42),
        expiresAt: daysFromNow(-12),
        ptTotal: 0,
        ptUsed: 0,
        nfc: "NFC-MEM-1004",
        faceSeed: null,
      },
      {
        name: "Arjun P.",
        email: "arjun@irondesk.gym",
        phone: "9845020005",
        age: 27,
        goal: "Powerlifting",
        trainerId: trainerVikramId,
        planId: yearlyPlan,
        status: "active" as const,
        startsAt: daysFromNow(-120),
        expiresAt: daysFromNow(245),
        ptTotal: 8,
        ptUsed: 3,
        nfc: "NFC-MEM-1005",
        faceSeed: "face-arjun-patel",
      },
      {
        name: "Sana R.",
        email: "sana@irondesk.gym",
        phone: "9845020006",
        age: 24,
        goal: "Hypertrophy",
        trainerId: trainerVikramId,
        planId: quarterlyPlan,
        status: "active" as const,
        startsAt: daysFromNow(-85),
        expiresAt: daysFromNow(5),
        ptTotal: 2,
        ptUsed: 0,
        nfc: "NFC-MEM-1006",
        faceSeed: "face-sana-rehman",
      },
      {
        name: "Kabir G.",
        email: "kabir@irondesk.gym",
        phone: "9845020007",
        age: 33,
        goal: "Strength",
        trainerId: trainerVikramId,
        planId: yearlyPlan,
        status: "active" as const,
        startsAt: daysFromNow(-361),
        expiresAt: daysFromNow(4),
        ptTotal: 8,
        ptUsed: 6,
        nfc: "NFC-MEM-1007",
        faceSeed: null,
      },
      {
        name: "Ananya I.",
        email: "ananya@irondesk.gym",
        phone: "9845020008",
        age: 28,
        goal: "Mobility & Strength",
        trainerId: trainerKavyaId,
        planId: quarterlyPlan,
        status: "active" as const,
        startsAt: daysFromNow(-87),
        expiresAt: daysFromNow(3),
        ptTotal: 2,
        ptUsed: 2,
        nfc: "NFC-MEM-1008",
        faceSeed: "face-ananya-iyer",
      },
      {
        name: "Dev S.",
        email: "dev@irondesk.gym",
        phone: "9845020009",
        age: 30,
        goal: "Conditioning",
        trainerId: trainerKavyaId,
        planId: yearlyPlan,
        status: "frozen" as const,
        startsAt: daysFromNow(-60),
        expiresAt: daysFromNow(315),
        ptTotal: 8,
        ptUsed: 2,
        nfc: "NFC-MEM-1009",
        faceSeed: null,
      },
      {
        name: "Tara B.",
        email: "tara@irondesk.gym",
        phone: "9845020010",
        age: 25,
        goal: "Strength",
        trainerId: trainerVikramId,
        planId: monthlyPlan,
        status: "active" as const,
        startsAt: daysFromNow(-24),
        expiresAt: daysFromNow(6),
        ptTotal: 0,
        ptUsed: 0,
        nfc: "NFC-MEM-1010",
        faceSeed: "face-tara-bose",
      },
    ];

    const memberIds: Record<string, string> = {};

    for (const m of membersSpec) {
      const uid = await insertUser(m.name, m.email, m.phone, "member");
      memberIds[m.email] = uid;

      await client.query(
        `INSERT INTO member_profiles (
          user_id, age, goal, assigned_trainer_id, plan_id, status, starts_at, expires_at,
          frozen_until, freeze_days_used, pt_sessions_total, pt_sessions_used
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          uid,
          m.age,
          m.goal,
          m.trainerId,
          m.planId,
          m.status,
          m.startsAt,
          m.expiresAt,
          m.status === "frozen" ? daysFromNow(14) : null,
          m.status === "frozen" ? 10 : 0,
          m.ptTotal,
          m.ptUsed,
        ]
      );

      await client.query(
        `INSERT INTO nfc_credentials (user_id, card_uid, label, reader_type, enrolled_by)
         VALUES ($1, $2, $3, 'web_nfc', $4)`,
        [uid, m.nfc, `${m.name} Keycard`, frontDeskId]
      );

      if (m.faceSeed) {
        await client.query(
          `INSERT INTO biometric_profiles (user_id, consent_given, consent_at, encrypted_template, liveness_verified, enrolled_by)
           VALUES ($1, true, NOW(), $2, true, $3)`,
          [uid, encryptFaceTemplate(generateDeterministicDemoDescriptor(m.faceSeed)), frontDeskId]
        );
      }
    }

    // 6. Payments & Overdue Dues
    const raviId = memberIds["ravi@irondesk.gym"];
    const nehaId = memberIds["neha@irondesk.gym"];
    const priyaId = memberIds["priya@irondesk.gym"];
    const amitId = memberIds["amit@irondesk.gym"];
    const arjunId = memberIds["arjun@irondesk.gym"];
    const sanaId = memberIds["sana@irondesk.gym"];
    const kabirId = memberIds["kabir@irondesk.gym"];
    const ananyaId = memberIds["ananya@irondesk.gym"];
    const taraId = memberIds["tara@irondesk.gym"];

    const paymentRows = [
      ["RCP-2026-101", raviId, quarterlyPlan, 3000, "UPI", "paid", "2026-11-15T07:30:00Z", null, "Quarterly renewal"],
      ["RCP-2026-082", raviId, quarterlyPlan, 3000, "Cash", "paid", "2026-08-15T08:10:00Z", null, "Quarterly renewal"],
      ["RCP-2026-044", raviId, quarterlyPlan, 3000, "UPI", "paid", "2026-05-15T07:45:00Z", null, "Initial membership"],
      ["RCP-2026-112", nehaId, monthlyPlan, 1200, "Cash", "paid", isoDateTimeDaysAgo(2, 18, 20), null, "Monthly floor plan"],
      ["RCP-2026-114", arjunId, yearlyPlan, 9999, "UPI", "paid", isoDateTimeDaysAgo(4, 9, 15), null, "Yearly membership"],
      ["RCP-2026-115", kabirId, yearlyPlan, 9999, "Card", "paid", isoDateTimeDaysAgo(8, 11, 5), null, "Yearly membership"],
      ["RCP-2026-116", ananyaId, quarterlyPlan, 3000, "UPI", "paid", isoDateTimeDaysAgo(10, 17, 40), null, "Quarterly plan"],
      ["RCP-2026-117", taraId, monthlyPlan, 1200, "UPI", "paid", isoDateTimeDaysAgo(6, 8, 50), null, "Monthly plan"],
      ["RCP-2026-118", sanaId, quarterlyPlan, 3000, "UPI", "paid", isoDateTimeDaysAgo(1, 19, 10), null, "Quarterly plan"],
      ["DUE-2026-201", amitId, monthlyPlan, 1200, "UPI", "due", null, daysFromNow(-12), "Monthly renewal 12 days late"],
      ["DUE-2026-202", priyaId, monthlyPlan, 1200, "Cash", "due", null, "2026-12-18", "Expired 18 Dec renewal due"],
    ] as const;

    for (const [rcp, mid, pid, amt, method, status, paidAt, dueDate, notes] of paymentRows) {
      await client.query(
        `INSERT INTO payments (receipt_number, member_id, plan_id, amount_inr, method, status, paid_at, due_date, notes, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [rcp, mid, pid, amt, method, status, paidAt, dueDate, notes, frontDeskId]
      );
    }

    // 7. Attendance Logs (Rich history for Ravi + weekly chart data + live front desk)
    const raviVisits = [
      [0, 7, 2, 8, 15, "nfc"],
      [2, 6, 55, 8, 0, "nfc"],
      [4, 7, 10, 8, 20, "face"],
      [6, 7, 0, 8, 5, "nfc"],
      [8, 7, 8, 8, 12, "nfc"],
      [10, 6, 58, 8, 4, "face"],
      [12, 7, 12, 8, 25, "nfc"],
      [14, 7, 4, 8, 18, "nfc"],
      [16, 6, 52, 8, 2, "nfc"],
      [18, 7, 15, 8, 30, "face"],
      [20, 7, 5, 8, 11, "nfc"],
      [22, 7, 0, 8, 14, "nfc"],
      [24, 6, 59, 8, 19, "nfc"],
      [26, 7, 6, 8, 22, "face"],
    ] as const;

    for (const [daysAgo, inH, inM, outH, outM, method] of raviVisits) {
      await client.query(
        `INSERT INTO attendance_logs (user_id, actor_role, direction, method, device_id, recorded_at)
         VALUES ($1, 'member', 'in', $2, $3, $4), ($1, 'member', 'out', $2, $3, $5)`,
        [
          raviId,
          method,
          gateDeviceId,
          isoDateTimeDaysAgo(daysAgo, inH, inM),
          isoDateTimeDaysAgo(daysAgo, outH, outM),
        ]
      );
    }

    // Live check-ins today for Front Desk (Ravi S. NFC in, Neha D. face in, Arjun P. NFC out)
    await client.query(
      `INSERT INTO attendance_logs (user_id, actor_role, direction, method, device_id, recorded_at)
       VALUES
         ($1, 'member', 'in', 'nfc', $4, $5),
         ($2, 'member', 'in', 'face', $4, $6),
         ($3, 'member', 'in', 'nfc', $4, $7),
         ($3, 'member', 'out', 'nfc', $4, $8)`,
      [
        raviId,
        nehaId,
        arjunId,
        gateDeviceId,
        isoDateTimeDaysAgo(0, 18, 42),
        isoDateTimeDaysAgo(0, 18, 38),
        isoDateTimeDaysAgo(0, 17, 15),
        isoDateTimeDaysAgo(0, 18, 30),
      ]
    );

    // Additional check-ins across the last 7 days so weekly chart is vivid and DB-driven
    const extraCheckIns = [
      [1, nehaId, "face"],
      [1, arjunId, "nfc"],
      [1, sanaId, "nfc"],
      [1, kabirId, "nfc"],
      [1, taraId, "face"],
      [2, nehaId, "nfc"],
      [2, ananyaId, "face"],
      [2, kabirId, "nfc"],
      [2, taraId, "nfc"],
      [3, arjunId, "nfc"],
      [3, sanaId, "face"],
      [3, ananyaId, "nfc"],
      [4, nehaId, "face"],
      [4, kabirId, "nfc"],
      [4, taraId, "nfc"],
      [5, arjunId, "nfc"],
      [5, sanaId, "nfc"],
      [6, ananyaId, "face"],
    ] as const;

    for (const [dAgo, uid, method] of extraCheckIns) {
      await client.query(
        `INSERT INTO attendance_logs (user_id, actor_role, direction, method, device_id, recorded_at)
         VALUES ($1, 'member', 'in', $2, $3, $4)`,
        [uid, method, gateDeviceId, isoDateTimeDaysAgo(dAgo, 18, 10)]
      );
    }

    // Denied check-in + open expired-plan alert for Priya M.
    await client.query(
      `INSERT INTO attendance_logs (user_id, actor_role, direction, method, device_id, denial_reason, recorded_at)
       VALUES ($1, 'member', 'denied', 'nfc', $2, 'Plan expired 18 Dec', $3)`,
      [priyaId, gateDeviceId, isoDateTimeDaysAgo(0, 18, 25)]
    );

    await client.query(
      `INSERT INTO access_alerts (user_id, alert_type, message, is_resolved, created_at)
       VALUES
         ($1, 'expired_plan', 'Priya M. tapped in with a plan that expired 18 Dec. Renew before entry.', false, $2),
         ($3, 'expired_plan', 'Amit K. has an overdue monthly plan (12 days late).', false, $4)`,
      [priyaId, isoDateTimeDaysAgo(0, 18, 25), amitId, isoDateTimeDaysAgo(1, 9, 15)]
    );

    // 8. Training Sessions for Coach Vikram (matches Trainer screen!)
    await client.query(
      `INSERT INTO training_sessions (trainer_id, member_id, scheduled_for, title, status, workout_notes)
       VALUES
         ($1, $2, $6, 'Barbell Squat & Press', 'done', 'Squat 5x5 @ 95 kg, Overhead press 4x6 @ 50 kg'),
         ($1, $3, $7, 'Kettlebell Conditioning', 'done', 'EMOM 20 mins: swings + goblet squats'),
         ($1, $4, $8, 'Deadlift Technique', 'missed', 'Member rescheduled for Friday'),
         ($1, $5, $9, 'Upper Body Hypertrophy', 'upcoming', 'Focus on bench press tempo & rows'),
         ($1, $2, $10, 'Deadlift Progression', 'upcoming', 'Target 3x5 @ 120 kg')`,
      [
        trainerVikramId,
        raviId,
        nehaId,
        arjunId,
        sanaId,
        isoDateTimeDaysAgo(0, 7, 0),
        isoDateTimeDaysAgo(0, 8, 0),
        isoDateTimeDaysAgo(0, 17, 0),
        isoDateTimeDaysAgo(0, 19, 0),
        isoDateTimeDaysAgo(-1, 7, 0),
      ]
    );

    // 9. Inquiries & Walk-ins
    await client.query(
      `INSERT INTO inquiries (name, phone, email, interest, source, status, trial_pass_code, trial_day, trial_expires_at, notes)
       VALUES
         ('Sana R.', '9845030001', 'sana.walkin@example.com', 'Free trial', 'walk_in', 'trial_active', 'TRIAL-4821', 1, $1, 'Interested in morning coached floor'),
         ('Vikram J.', '9845030002', null, 'Quarterly', 'walk_in', 'contacted', null, 0, null, 'Call back tomorrow'),
         ('Ritu S.', '9845030003', 'ritu@example.com', 'Free trial', 'website', 'trial_active', 'TRIAL-4822', 2, $2, 'Evening kettlebell trial'),
         ('Kiran M.', '9845030004', 'kiran@example.com', 'Monthly', 'website', 'new', null, 0, null, 'Requested evening tour')`,
      [daysFromNow(2), daysFromNow(1)]
    );
  });

  console.log("Seeded IronDesk Gym demo database successfully.");
}

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      await getPool().end();
    })
    .catch(async (err) => {
      console.error("Failed to seed database:", err);
      await getPool().end();
      process.exit(1);
    });
}
