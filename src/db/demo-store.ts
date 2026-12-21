import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { hasDatabaseUrl } from "./pool";
import { hashPassword, normalizePhone } from "@/lib/auth/password";
import type { StaffPermissions, UserRole } from "@/lib/auth/session";
import {
  cosineSimilarity,
  decryptFaceTemplate,
  encryptFaceTemplate,
  FACE_DESCRIPTOR_LENGTH,
  generateDeterministicDemoDescriptor,
} from "@/lib/hardware/face/crypto";
import type { AttendanceMethod, AttendanceResult } from "@/lib/hardware/access";
import type { LivenessChallengeType, LivenessProof } from "@/lib/hardware/face/server";
import type { GymSettings, PlanRecord } from "@/lib/queries/public";
import type { AdminOverviewData } from "@/lib/queries/admin";
import type { FrontDeskOverviewData } from "@/lib/queries/front-desk";
import type { TrainerOverviewData } from "@/lib/queries/trainer";
import type { MemberOverviewData } from "@/lib/queries/member";

export function isDemoStoreActive(): boolean {
  return !hasDatabaseUrl() || process.env.DEMO_MODE === "true";
}

interface DemoUser {
  id: string;
  fullName: string;
  email: string | null;
  phone: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

interface DemoMemberProfile {
  userId: string;
  age: number | null;
  goal: string;
  assignedTrainerId: string | null;
  planId: number | null;
  status: "active" | "frozen" | "expired";
  startsAt: string;
  expiresAt: string;
  frozenUntil: string | null;
  freezeDaysUsed: number;
  ptSessionsTotal: number;
  ptSessionsUsed: number;
}

interface DemoStaffMeta {
  permissions: StaffPermissions;
  specialty: string | null;
  shiftLabel: string | null;
}

interface DemoDevice {
  id: string;
  name: string;
  deviceType: "web_nfc" | "usb_hid" | "network_reader" | "face_kiosk";
  location: string;
  endpointOrPort: string | null;
  apiKeyHash: string | null;
  isActive: boolean;
  lastHeartbeatAt: string | null;
}

interface DemoNfc {
  id: string;
  userId: string;
  cardUid: string;
  label: string;
  readerType: "web_nfc" | "usb_hid" | "network_reader" | "simulator";
  isActive: boolean;
}

interface DemoBiometric {
  userId: string;
  consentGiven: boolean;
  consentAt: string;
  encryptedTemplate: string;
}

interface DemoChallenge {
  id: string;
  challengeType: LivenessChallengeType;
  nonce: string;
  expiresAtMs: number;
  usedAt: string | null;
}

interface DemoAttendance {
  id: string;
  userId: string;
  actorRole: UserRole;
  direction: "in" | "out" | "denied";
  method: AttendanceMethod;
  deviceId: string | null;
  denialReason: string | null;
  recordedAt: string;
}

interface DemoAlert {
  id: string;
  userId: string;
  alertType: string;
  message: string;
  isResolved: boolean;
  createdAt: string;
}

interface DemoPayment {
  id: string;
  receiptNumber: string;
  memberId: string;
  planId: number | null;
  amountInr: number;
  method: "UPI" | "Cash" | "Card";
  status: "paid" | "due";
  paidAt: string | null;
  dueDate: string | null;
  notes: string | null;
  createdAt: string;
}

interface DemoSession {
  id: string;
  trainerId: string;
  memberId: string;
  scheduledFor: string;
  title: string;
  status: "upcoming" | "done" | "missed" | "cancelled";
  workoutNotes: string | null;
}

interface DemoInquiry {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  interest: string;
  source: "website" | "walk_in";
  status: "new" | "trial_active" | "contacted" | "converted" | "closed";
  trialPassCode: string | null;
  trialDay: number;
  trialExpiresAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface DemoStoreState {
  settings: GymSettings;
  plans: PlanRecord[];
  nextPlanId: number;
  users: DemoUser[];
  staffMeta: Map<string, DemoStaffMeta>;
  memberProfiles: Map<string, DemoMemberProfile>;
  devices: DemoDevice[];
  nfcCredentials: DemoNfc[];
  biometrics: Map<string, DemoBiometric>;
  challenges: Map<string, DemoChallenge>;
  attendance: DemoAttendance[];
  alerts: DemoAlert[];
  payments: DemoPayment[];
  sessions: DemoSession[];
  inquiries: DemoInquiry[];
}

declare global {
  var __ironDeskDemoStore: DemoStoreState | undefined;
}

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

function formatShortDate(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function defaultStaffPerms(role: UserRole): StaffPermissions {
  const isAdmin = role === "admin";
  const isDesk = role === "front_desk";
  return {
    can_register_members: isAdmin || isDesk,
    can_log_payments: isAdmin || isDesk,
    can_freeze_renew: isAdmin || isDesk,
    can_enroll_hardware: isAdmin || isDesk,
    can_manage_trials: isAdmin || isDesk,
    can_override_access: isAdmin,
    can_manage_plans: isAdmin,
    can_manage_staff: isAdmin,
  };
}

function createInitialStore(): DemoStoreState {
  const passHash = hashPassword("irondesk123");
  const readerKey = process.env.NETWORK_READER_DEFAULT_KEY || "irondesk-reader-key-2026";

  const settings: GymSettings = {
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

  const plans: PlanRecord[] = [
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

  const gateId = "dev-gate-1";
  const devices: DemoDevice[] = [
    {
      id: gateId,
      name: "Main Turnstile Reader",
      deviceType: "network_reader",
      location: "Front Entrance",
      endpointOrPort: "/api/hardware/nfc/network-event",
      apiKeyHash: sha256Hex(readerKey),
      isActive: true,
      lastHeartbeatAt: new Date().toISOString(),
    },
    {
      id: "dev-usb-1",
      name: "Front Desk USB Scanner",
      deviceType: "usb_hid",
      location: "Reception Desk",
      endpointOrPort: "USB-HID Keyboard Wedge",
      apiKeyHash: null,
      isActive: true,
      lastHeartbeatAt: new Date().toISOString(),
    },
    {
      id: "dev-webnfc-1",
      name: "Android Door Tablet",
      deviceType: "web_nfc",
      location: "Side Entrance",
      endpointOrPort: "Web NFC NDEFReader",
      apiKeyHash: null,
      isActive: true,
      lastHeartbeatAt: new Date().toISOString(),
    },
    {
      id: "dev-face-1",
      name: "Lobby Face Kiosk",
      deviceType: "face_kiosk",
      location: "Main Lobby",
      endpointOrPort: "Webcam + Liveness v1",
      apiKeyHash: null,
      isActive: true,
      lastHeartbeatAt: new Date().toISOString(),
    },
  ];

  const users: DemoUser[] = [];
  const staffMeta = new Map<string, DemoStaffMeta>();
  const memberProfiles = new Map<string, DemoMemberProfile>();
  const nfcCredentials: DemoNfc[] = [];
  const biometrics = new Map<string, DemoBiometric>();

  const addUser = (
    id: string,
    fullName: string,
    email: string | null,
    phone: string,
    role: UserRole
  ) => {
    users.push({
      id,
      fullName,
      email,
      phone,
      passwordHash: passHash,
      role,
      isActive: true,
      createdAt: new Date().toISOString(),
    });
    return id;
  };

  // Staff (5)
  const adminId = addUser("u-admin-1", "Meera Nair", "owner@irondesk.gym", "9845010001", "admin");
  staffMeta.set(adminId, {
    permissions: defaultStaffPerms("admin"),
    specialty: "Gym Owner",
    shiftLabel: "All shifts",
  });

  const deskId = addUser("u-desk-1", "Maya Rao", "desk@irondesk.gym", "9845010002", "front_desk");
  staffMeta.set(deskId, {
    permissions: defaultStaffPerms("front_desk"),
    specialty: "Morning Front Desk",
    shiftLabel: "5:30 am – 2:00 pm",
  });

  const rohanId = addUser("u-desk-2", "Rohan Deshmukh", "rohan@irondesk.gym", "9845010005", "front_desk");
  staffMeta.set(rohanId, {
    permissions: defaultStaffPerms("front_desk"),
    specialty: "Evening Front Desk",
    shiftLabel: "2:00 pm – 10:00 pm",
  });

  const vikramId = addUser("u-trn-1", "Coach Vikram", "vikram@irondesk.gym", "9845010003", "trainer");
  staffMeta.set(vikramId, {
    permissions: defaultStaffPerms("trainer"),
    specialty: "Barbell Strength & Powerlifting",
    shiftLabel: "5:30 am – 1:30 pm",
  });

  const kavyaId = addUser("u-trn-2", "Coach Kavya", "kavya@irondesk.gym", "9845010004", "trainer");
  staffMeta.set(kavyaId, {
    permissions: defaultStaffPerms("trainer"),
    specialty: "Kettlebell Conditioning & Mobility",
    shiftLabel: "2:00 pm – 10:00 pm",
  });

  nfcCredentials.push(
    { id: "nfc-trn-1", userId: vikramId, cardUid: "NFC-TRN-001", label: "Coach Vikram Staff Tag", readerType: "usb_hid", isActive: true },
    { id: "nfc-trn-2", userId: kavyaId, cardUid: "NFC-TRN-002", label: "Coach Kavya Staff Tag", readerType: "usb_hid", isActive: true },
    { id: "nfc-dsk-1", userId: deskId, cardUid: "NFC-DSK-001", label: "Maya Desk Keyfob", readerType: "usb_hid", isActive: true }
  );

  biometrics.set(vikramId, {
    userId: vikramId,
    consentGiven: true,
    consentAt: new Date().toISOString(),
    encryptedTemplate: encryptFaceTemplate(generateDeterministicDemoDescriptor("face-coach-vikram")),
  });

  const membersSpec = [
    { id: "u-mem-1", name: "Ravi S.", email: "ravi@irondesk.gym", phone: "9845020001", age: 29, goal: "Strength", trainerId: vikramId, planId: 2, status: "active" as const, startsAt: daysFromNow(-35), expiresAt: "2027-02-14", ptTotal: 8, ptUsed: 5, nfc: "NFC-MEM-1001", faceSeed: "face-ravi-sharma" },
    { id: "u-mem-2", name: "Neha D.", email: "neha@irondesk.gym", phone: "9845020002", age: 26, goal: "Conditioning", trainerId: vikramId, planId: 1, status: "active" as const, startsAt: daysFromNow(-12), expiresAt: daysFromNow(18), ptTotal: 2, ptUsed: 1, nfc: "NFC-MEM-1002", faceSeed: "face-neha-desai" },
    { id: "u-mem-3", name: "Priya M.", email: "priya@irondesk.gym", phone: "9845020003", age: 31, goal: "Strength & Core", trainerId: kavyaId, planId: 1, status: "expired" as const, startsAt: daysFromNow(-33), expiresAt: "2026-12-18", ptTotal: 0, ptUsed: 0, nfc: "NFC-MEM-1003", faceSeed: null },
    { id: "u-mem-4", name: "Amit K.", email: "amit@irondesk.gym", phone: "9845020004", age: 34, goal: "Fat Loss", trainerId: kavyaId, planId: 1, status: "expired" as const, startsAt: daysFromNow(-42), expiresAt: daysFromNow(-12), ptTotal: 0, ptUsed: 0, nfc: "NFC-MEM-1004", faceSeed: null },
    { id: "u-mem-5", name: "Arjun P.", email: "arjun@irondesk.gym", phone: "9845020005", age: 27, goal: "Powerlifting", trainerId: vikramId, planId: 3, status: "active" as const, startsAt: daysFromNow(-120), expiresAt: daysFromNow(245), ptTotal: 8, ptUsed: 3, nfc: "NFC-MEM-1005", faceSeed: "face-arjun-patel" },
    { id: "u-mem-6", name: "Sana R.", email: "sana@irondesk.gym", phone: "9845020006", age: 24, goal: "Hypertrophy", trainerId: vikramId, planId: 2, status: "active" as const, startsAt: daysFromNow(-85), expiresAt: daysFromNow(5), ptTotal: 2, ptUsed: 0, nfc: "NFC-MEM-1006", faceSeed: "face-sana-rehman" },
    { id: "u-mem-7", name: "Kabir G.", email: "kabir@irondesk.gym", phone: "9845020007", age: 33, goal: "Strength", trainerId: vikramId, planId: 3, status: "active" as const, startsAt: daysFromNow(-361), expiresAt: daysFromNow(4), ptTotal: 8, ptUsed: 6, nfc: "NFC-MEM-1007", faceSeed: null },
    { id: "u-mem-8", name: "Ananya I.", email: "ananya@irondesk.gym", phone: "9845020008", age: 28, goal: "Mobility & Strength", trainerId: kavyaId, planId: 2, status: "active" as const, startsAt: daysFromNow(-87), expiresAt: daysFromNow(3), ptTotal: 2, ptUsed: 2, nfc: "NFC-MEM-1008", faceSeed: "face-ananya-iyer" },
    { id: "u-mem-9", name: "Dev S.", email: "dev@irondesk.gym", phone: "9845020009", age: 30, goal: "Conditioning", trainerId: kavyaId, planId: 3, status: "frozen" as const, startsAt: daysFromNow(-60), expiresAt: daysFromNow(315), ptTotal: 8, ptUsed: 2, nfc: "NFC-MEM-1009", faceSeed: null },
    { id: "u-mem-10", name: "Tara B.", email: "tara@irondesk.gym", phone: "9845020010", age: 25, goal: "Strength", trainerId: vikramId, planId: 1, status: "active" as const, startsAt: daysFromNow(-24), expiresAt: daysFromNow(6), ptTotal: 0, ptUsed: 0, nfc: "NFC-MEM-1010", faceSeed: "face-tara-bose" },
  ];

  for (const m of membersSpec) {
    addUser(m.id, m.name, m.email, m.phone, "member");
    memberProfiles.set(m.id, {
      userId: m.id,
      age: m.age,
      goal: m.goal,
      assignedTrainerId: m.trainerId,
      planId: m.planId,
      status: m.status,
      startsAt: m.startsAt,
      expiresAt: m.expiresAt,
      frozenUntil: m.status === "frozen" ? daysFromNow(14) : null,
      freezeDaysUsed: m.status === "frozen" ? 10 : 0,
      ptSessionsTotal: m.ptTotal,
      ptSessionsUsed: m.ptUsed,
    });
    nfcCredentials.push({
      id: `nfc-${m.id}`,
      userId: m.id,
      cardUid: m.nfc,
      label: `${m.name} Keycard`,
      readerType: "web_nfc",
      isActive: true,
    });
    if (m.faceSeed) {
      biometrics.set(m.id, {
        userId: m.id,
        consentGiven: true,
        consentAt: new Date().toISOString(),
        encryptedTemplate: encryptFaceTemplate(generateDeterministicDemoDescriptor(m.faceSeed)),
      });
    }
  }

  const attendance: DemoAttendance[] = [
    { id: "att-trn-1", userId: vikramId, actorRole: "trainer", direction: "in", method: "face", deviceId: gateId, denialReason: null, recordedAt: isoDateTimeDaysAgo(0, 5, 28) },
    { id: "att-ravi-1", userId: "u-mem-1", actorRole: "member", direction: "in", method: "nfc", deviceId: gateId, denialReason: null, recordedAt: isoDateTimeDaysAgo(0, 18, 42) },
    { id: "att-neha-1", userId: "u-mem-2", actorRole: "member", direction: "in", method: "face", deviceId: gateId, denialReason: null, recordedAt: isoDateTimeDaysAgo(0, 18, 38) },
    { id: "att-arjun-out", userId: "u-mem-5", actorRole: "member", direction: "out", method: "nfc", deviceId: gateId, denialReason: null, recordedAt: isoDateTimeDaysAgo(0, 18, 30) },
    { id: "att-priya-den", userId: "u-mem-3", actorRole: "member", direction: "denied", method: "nfc", deviceId: gateId, denialReason: "Plan expired 18 Dec", recordedAt: isoDateTimeDaysAgo(0, 18, 25) },
    { id: "att-arjun-in", userId: "u-mem-5", actorRole: "member", direction: "in", method: "nfc", deviceId: gateId, denialReason: null, recordedAt: isoDateTimeDaysAgo(0, 17, 15) },
  ];

  const raviPast = [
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
  ] as const;

  for (const [dAgo, ih, im, oh, om, method] of raviPast) {
    attendance.push(
      { id: randomUUID(), userId: "u-mem-1", actorRole: "member", direction: "in", method, deviceId: gateId, denialReason: null, recordedAt: isoDateTimeDaysAgo(dAgo, ih, im) },
      { id: randomUUID(), userId: "u-mem-1", actorRole: "member", direction: "out", method, deviceId: gateId, denialReason: null, recordedAt: isoDateTimeDaysAgo(dAgo, oh, om) }
    );
  }

  for (const [dAgo, uid, method] of [
    [1, "u-mem-2", "face"], [1, "u-mem-5", "nfc"], [1, "u-mem-6", "nfc"], [1, "u-mem-7", "nfc"], [1, "u-mem-10", "face"],
    [2, "u-mem-2", "nfc"], [2, "u-mem-8", "face"], [2, "u-mem-7", "nfc"], [2, "u-mem-10", "nfc"],
    [3, "u-mem-5", "nfc"], [3, "u-mem-6", "face"], [3, "u-mem-8", "nfc"],
    [4, "u-mem-2", "face"], [4, "u-mem-7", "nfc"], [4, "u-mem-10", "nfc"],
    [5, "u-mem-5", "nfc"], [5, "u-mem-6", "nfc"],
    [6, "u-mem-8", "face"],
  ] as const) {
    attendance.push({
      id: randomUUID(),
      userId: uid,
      actorRole: "member",
      direction: "in",
      method,
      deviceId: gateId,
      denialReason: null,
      recordedAt: isoDateTimeDaysAgo(dAgo, 18, 10),
    });
  }

  const alerts: DemoAlert[] = [
    {
      id: "alert-1",
      userId: "u-mem-3",
      alertType: "expired_plan",
      message: "Priya M. tapped in with a plan that expired 18 Dec. Renew before entry.",
      isResolved: false,
      createdAt: isoDateTimeDaysAgo(0, 18, 25),
    },
    {
      id: "alert-2",
      userId: "u-mem-4",
      alertType: "expired_plan",
      message: "Amit K. has an overdue monthly plan (12 days late).",
      isResolved: false,
      createdAt: isoDateTimeDaysAgo(1, 9, 15),
    },
  ];

  const payments: DemoPayment[] = [
    { id: "pay-1", receiptNumber: "RCP-2026-101", memberId: "u-mem-1", planId: 2, amountInr: 3000, method: "UPI", status: "paid", paidAt: "2026-11-15T07:30:00Z", dueDate: null, notes: "Quarterly renewal", createdAt: "2026-11-15T07:30:00Z" },
    { id: "pay-2", receiptNumber: "RCP-2026-082", memberId: "u-mem-1", planId: 2, amountInr: 3000, method: "Cash", status: "paid", paidAt: "2026-08-15T08:10:00Z", dueDate: null, notes: "Quarterly renewal", createdAt: "2026-08-15T08:10:00Z" },
    { id: "pay-3", receiptNumber: "RCP-2026-044", memberId: "u-mem-1", planId: 2, amountInr: 3000, method: "UPI", status: "paid", paidAt: "2026-05-15T07:45:00Z", dueDate: null, notes: "Initial membership", createdAt: "2026-05-15T07:45:00Z" },
    { id: "pay-4", receiptNumber: "RCP-2026-112", memberId: "u-mem-2", planId: 1, amountInr: 1200, method: "Cash", status: "paid", paidAt: isoDateTimeDaysAgo(2, 18, 20), dueDate: null, notes: "Monthly floor plan", createdAt: isoDateTimeDaysAgo(2, 18, 20) },
    { id: "pay-5", receiptNumber: "RCP-2026-114", memberId: "u-mem-5", planId: 3, amountInr: 9999, method: "UPI", status: "paid", paidAt: isoDateTimeDaysAgo(4, 9, 15), dueDate: null, notes: "Yearly membership", createdAt: isoDateTimeDaysAgo(4, 9, 15) },
    { id: "pay-6", receiptNumber: "RCP-2026-115", memberId: "u-mem-7", planId: 3, amountInr: 9999, method: "Card", status: "paid", paidAt: isoDateTimeDaysAgo(8, 11, 5), dueDate: null, notes: "Yearly membership", createdAt: isoDateTimeDaysAgo(8, 11, 5) },
    { id: "pay-7", receiptNumber: "RCP-2026-116", memberId: "u-mem-8", planId: 2, amountInr: 3000, method: "UPI", status: "paid", paidAt: isoDateTimeDaysAgo(10, 17, 40), dueDate: null, notes: "Quarterly plan", createdAt: isoDateTimeDaysAgo(10, 17, 40) },
    { id: "pay-8", receiptNumber: "RCP-2026-117", memberId: "u-mem-10", planId: 1, amountInr: 1200, method: "UPI", status: "paid", paidAt: isoDateTimeDaysAgo(6, 8, 50), dueDate: null, notes: "Monthly plan", createdAt: isoDateTimeDaysAgo(6, 8, 50) },
    { id: "pay-9", receiptNumber: "RCP-2026-118", memberId: "u-mem-6", planId: 2, amountInr: 3000, method: "UPI", status: "paid", paidAt: isoDateTimeDaysAgo(1, 19, 10), dueDate: null, notes: "Quarterly plan", createdAt: isoDateTimeDaysAgo(1, 19, 10) },
    { id: "pay-10", receiptNumber: "DUE-2026-201", memberId: "u-mem-4", planId: 1, amountInr: 1200, method: "UPI", status: "due", paidAt: null, dueDate: daysFromNow(-12), notes: "Monthly renewal 12 days late", createdAt: isoDateTimeDaysAgo(12, 9, 0) },
    { id: "pay-11", receiptNumber: "DUE-2026-202", memberId: "u-mem-3", planId: 1, amountInr: 1200, method: "Cash", status: "due", paidAt: null, dueDate: "2026-12-18", notes: "Expired 18 Dec renewal due", createdAt: isoDateTimeDaysAgo(3, 9, 0) },
  ];

  const sessions: DemoSession[] = [
    { id: "sess-1", trainerId: vikramId, memberId: "u-mem-1", scheduledFor: isoDateTimeDaysAgo(0, 7, 0), title: "Barbell Squat & Press", status: "done", workoutNotes: "Squat 5x5 @ 95 kg, Overhead press 4x6 @ 50 kg" },
    { id: "sess-2", trainerId: vikramId, memberId: "u-mem-2", scheduledFor: isoDateTimeDaysAgo(0, 8, 0), title: "Kettlebell Conditioning", status: "done", workoutNotes: "EMOM 20 mins: swings + goblet squats" },
    { id: "sess-3", trainerId: vikramId, memberId: "u-mem-5", scheduledFor: isoDateTimeDaysAgo(0, 17, 0), title: "Deadlift Technique", status: "missed", workoutNotes: "Member rescheduled for Friday" },
    { id: "sess-4", trainerId: vikramId, memberId: "u-mem-6", scheduledFor: isoDateTimeDaysAgo(0, 19, 0), title: "Upper Body Hypertrophy", status: "upcoming", workoutNotes: "Focus on bench press tempo & rows" },
    { id: "sess-5", trainerId: vikramId, memberId: "u-mem-1", scheduledFor: isoDateTimeDaysAgo(-1, 7, 0), title: "Deadlift Progression", status: "upcoming", workoutNotes: "Target 3x5 @ 120 kg" },
  ];

  const inquiries: DemoInquiry[] = [
    { id: "inq-1", name: "Sana R.", phone: "9845030001", email: "sana.walkin@example.com", interest: "Free trial", source: "walk_in", status: "trial_active", trialPassCode: "TRIAL-4821", trialDay: 1, trialExpiresAt: daysFromNow(2), notes: "Interested in morning coached floor", createdAt: new Date().toISOString() },
    { id: "inq-2", name: "Vikram J.", phone: "9845030002", email: null, interest: "Quarterly", source: "walk_in", status: "contacted", trialPassCode: null, trialDay: 0, trialExpiresAt: null, notes: "Call back tomorrow", createdAt: isoDateTimeDaysAgo(1, 16, 0) },
    { id: "inq-3", name: "Ritu S.", phone: "9845030003", email: "ritu@example.com", interest: "Free trial", source: "website", status: "trial_active", trialPassCode: "TRIAL-4822", trialDay: 2, trialExpiresAt: daysFromNow(1), notes: "Evening kettlebell trial", createdAt: isoDateTimeDaysAgo(1, 12, 0) },
    { id: "inq-4", name: "Kiran M.", phone: "9845030004", email: "kiran@example.com", interest: "Monthly", source: "website", status: "new", trialPassCode: null, trialDay: 0, trialExpiresAt: null, notes: "Requested evening tour", createdAt: isoDateTimeDaysAgo(2, 10, 0) },
  ];

  return {
    settings,
    plans,
    nextPlanId: 4,
    users,
    staffMeta,
    memberProfiles,
    devices,
    nfcCredentials,
    biometrics,
    challenges: new Map(),
    attendance,
    alerts,
    payments,
    sessions,
    inquiries,
  };
}

export function getDemoStore(): DemoStoreState {
  if (!globalThis.__ironDeskDemoStore) {
    globalThis.__ironDeskDemoStore = createInitialStore();
  }
  return globalThis.__ironDeskDemoStore;
}

export function demoGetPublicData() {
  const s = getDemoStore();
  return {
    settings: { ...s.settings },
    plans: s.plans.filter((p) => p.is_active).sort((a, b) => a.sort_order - b.sort_order),
  };
}

export function demoFindUserByIdentifier(identifier: string) {
  const s = getDemoStore();
  const trimmed = identifier.trim();
  if (trimmed.includes("@")) {
    return s.users.find((u) => u.email?.toLowerCase() === trimmed.toLowerCase()) ?? null;
  }
  const phone = normalizePhone(trimmed);
  return s.users.find((u) => u.phone === phone) ?? null;
}

export function demoFindUserById(userId: string) {
  const s = getDemoStore();
  const user = s.users.find((u) => u.id === userId);
  if (!user) return null;
  const meta = s.staffMeta.get(user.id);
  return {
    ...user,
    permissions: meta?.permissions ?? defaultStaffPerms(user.role),
  };
}

export function demoRecordAttendance(params: {
  userId: string;
  method: AttendanceMethod;
  requestedDirection?: "in" | "out" | "auto";
  deviceId?: string | null;
  overrideAccess?: boolean;
}): AttendanceResult {
  const s = getDemoStore();
  const user = s.users.find((u) => u.id === params.userId);
  if (!user || !user.isActive) {
    throw new Error("Account is inactive or not found.");
  }
  const todayStr = new Date().toISOString().slice(0, 10);
  let direction: "in" | "out" = "in";
  if ((params.requestedDirection || "auto") === "auto") {
    const last = s.attendance
      .filter((a) => a.userId === user.id && (a.direction === "in" || a.direction === "out") && a.recordedAt.slice(0, 10) === todayStr)
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
    direction = last?.direction === "in" ? "out" : "in";
  } else {
    direction = params.requestedDirection as "in" | "out";
  }

  if (user.role === "member" && direction === "in" && !params.overrideAccess) {
    const mp = s.memberProfiles.get(user.id);
    const rule = s.settings.access_rule;
    const isFrozen = mp?.status === "frozen";
    const isExpired = mp?.status === "expired" || (mp ? mp.expiresAt < todayStr : false);
    if (isFrozen || isExpired) {
      const daysLate = mp ? Math.max(0, Math.floor((Date.parse(todayStr) - Date.parse(mp.expiresAt)) / 86_400_000)) : 0;
      const dateText = mp ? formatShortDate(mp.expiresAt) : "recently";
      const reason = isFrozen ? "Membership frozen" : `Plan expired ${dateText}`;
      const recordedAt = new Date().toISOString();

      if (rule === "block_expired" || (rule === "grace_3d" && (isFrozen || daysLate > 3))) {
        s.attendance.unshift({
          id: randomUUID(),
          userId: user.id,
          actorRole: user.role,
          direction: "denied",
          method: params.method,
          deviceId: params.deviceId ?? null,
          denialReason: reason,
          recordedAt,
        });
        const alertMsg = isFrozen
          ? `${user.fullName} tapped in while membership is frozen. Unfreeze at desk before entry.`
          : `${user.fullName} tapped in with a plan that expired ${dateText}. Renew before entry.`;
        s.alerts.unshift({
          id: randomUUID(),
          userId: user.id,
          alertType: isFrozen ? "frozen_plan" : "expired_plan",
          message: alertMsg,
          isResolved: false,
          createdAt: recordedAt,
        });
        return {
          allowed: false,
          direction: "denied",
          method: params.method,
          userName: user.fullName,
          userRole: user.role,
          recordedAt,
          message: alertMsg,
          alertCreated: true,
        };
      }
    }
  }

  const recordedAt = new Date().toISOString();
  s.attendance.unshift({
    id: randomUUID(),
    userId: user.id,
    actorRole: user.role,
    direction,
    method: params.method,
    deviceId: params.deviceId ?? null,
    denialReason: null,
    recordedAt,
  });

  return {
    allowed: true,
    direction,
    method: params.method,
    userName: user.fullName,
    userRole: user.role,
    recordedAt,
    message:
      direction === "in"
        ? `${user.fullName} clocked in (${params.method.toUpperCase()}).`
        : `${user.fullName} clocked out (${params.method.toUpperCase()}).`,
  };
}

export function demoCreateLivenessChallenge() {
  const s = getDemoStore();
  const types: LivenessChallengeType[] = ["turn_left", "blink_twice", "nod"];
  const challengeType = types[Math.floor(Math.random() * types.length)];
  const id = randomUUID();
  const nonce = randomBytes(12).toString("hex");
  const expiresAtMs = Date.now() + 90_000;
  s.challenges.set(id, { id, challengeType, nonce, expiresAtMs, usedAt: null });

  const prompts: Record<LivenessChallengeType, string> = {
    turn_left: "Turn your head slightly left, then center",
    blink_twice: "Blink naturally twice while facing the camera",
    nod: "Give one gentle nod toward the camera",
  };
  return {
    id,
    challengeType,
    prompt: prompts[challengeType],
    nonce,
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

export function demoVerifyLiveness(challengeId?: string, proof?: LivenessProof) {
  const s = getDemoStore();
  if (!s.settings.face_liveness_required) return { ok: true };
  if (!challengeId || !proof) return { ok: false, error: "Liveness challenge verification is required." };
  const c = s.challenges.get(challengeId);
  if (!c) return { ok: false, error: "Liveness challenge not found." };
  if (c.usedAt) return { ok: false, error: "Liveness challenge already used. Please retry." };
  if (c.expiresAtMs < Date.now()) return { ok: false, error: "Liveness challenge expired. Please retry." };
  c.usedAt = new Date().toISOString();
  if (!proof.passed || proof.score < 0.65) {
    return { ok: false, error: "Liveness check failed (static photo or insufficient motion). Use password fallback if needed." };
  }
  if (proof.method === "webcam" && (proof.frameDelta ?? 0) < 0.008) {
    return { ok: false, error: "No natural facial motion detected during liveness check." };
  }
  return { ok: true };
}

export function demoEnrollFace(params: {
  userId: string;
  consentGiven: boolean;
  descriptor: number[];
  challengeId?: string;
  livenessProof?: LivenessProof;
}) {
  if (!params.consentGiven) throw new Error("Explicit member consent is required before storing face data.");
  if (!Array.isArray(params.descriptor) || params.descriptor.length !== FACE_DESCRIPTOR_LENGTH) {
    throw new Error("Invalid face descriptor dimensions.");
  }
  const liv = demoVerifyLiveness(params.challengeId, params.livenessProof);
  if (!liv.ok) throw new Error(liv.error || "Liveness check failed.");
  getDemoStore().biometrics.set(params.userId, {
    userId: params.userId,
    consentGiven: true,
    consentAt: new Date().toISOString(),
    encryptedTemplate: encryptFaceTemplate(params.descriptor),
  });
}

export function demoDeleteFace(userId: string) {
  getDemoStore().biometrics.delete(userId);
}

export function demoMatchFace(params: {
  descriptor: number[];
  challengeId?: string;
  livenessProof?: LivenessProof;
}):
  | { matched: true; userId: string; fullName: string; role: UserRole; confidence: number }
  | { matched: false; error: string; bestScore?: number } {
  if (!Array.isArray(params.descriptor) || params.descriptor.length !== FACE_DESCRIPTOR_LENGTH) {
    return { matched: false, error: "Invalid face capture payload." };
  }
  const liv = demoVerifyLiveness(params.challengeId, params.livenessProof);
  if (!liv.ok) return { matched: false, error: liv.error || "Liveness check failed." };

  const s = getDemoStore();
  let bestUser: DemoUser | null = null;
  let bestScore = -1;
  for (const bio of s.biometrics.values()) {
    if (!bio.consentGiven) continue;
    const u = s.users.find((x) => x.id === bio.userId && x.isActive);
    if (!u) continue;
    const score = cosineSimilarity(params.descriptor, decryptFaceTemplate(bio.encryptedTemplate));
    if (score > bestScore) {
      bestScore = score;
      bestUser = u;
    }
  }
  if (!bestUser || bestScore < s.settings.face_min_confidence) {
    return {
      matched: false,
      error: "Face did not match an enrolled profile. Try again or use password fallback.",
      bestScore: Number(bestScore.toFixed(3)),
    };
  }
  return {
    matched: true,
    userId: bestUser.id,
    fullName: bestUser.fullName,
    role: bestUser.role,
    confidence: Number(bestScore.toFixed(3)),
  };
}

export function demoGetMemberOverview(userId: string): MemberOverviewData | null {
  const s = getDemoStore();
  const u = s.users.find((x) => x.id === userId);
  const mp = s.memberProfiles.get(userId);
  if (!u || !mp) return null;
  const plan = s.plans.find((p) => p.id === mp.planId);
  const trainer = mp.assignedTrainerId ? s.users.find((t) => t.id === mp.assignedTrainerId) : null;
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const visitsThisMonth = s.attendance.filter(
    (a) => a.userId === userId && a.direction === "in" && a.recordedAt.slice(0, 7) === monthPrefix
  ).length;
  const bio = s.biometrics.get(userId);

  return {
    profile: {
      userId: u.id,
      fullName: u.fullName,
      firstName: u.fullName.trim().split(/\s+/)[0] || u.fullName,
      email: u.email,
      phone: u.phone,
      planName: plan?.name || "No plan",
      planPriceInr: plan?.price_inr ?? 0,
      status: mp.status,
      expiresAt: mp.expiresAt,
      frozenUntil: mp.frozenUntil,
      ptSessionsLeft: Math.max(0, mp.ptSessionsTotal - mp.ptSessionsUsed),
      ptSessionsTotal: mp.ptSessionsTotal,
      trainerName: trainer?.fullName ?? null,
      visitsThisMonth,
    },
    receipts: s.payments
      .filter((p) => p.memberId === userId)
      .sort((a, b) => (b.paidAt || b.createdAt).localeCompare(a.paidAt || a.createdAt))
      .map((p) => ({
        id: p.id,
        receiptNumber: p.receiptNumber,
        amountInr: p.amountInr,
        method: p.method,
        status: p.status,
        paidAt: p.paidAt,
        planName: s.plans.find((pl) => pl.id === p.planId)?.name ?? null,
        notes: p.notes,
      })),
    attendance: s.attendance
      .filter((a) => a.userId === userId)
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .slice(0, 30)
      .map((a) => ({
        id: a.id,
        direction: a.direction,
        method: a.method,
        recordedAt: a.recordedAt,
        denialReason: a.denialReason,
      })),
    nfcCards: s.nfcCredentials
      .filter((c) => c.userId === userId && c.isActive)
      .map((c) => ({ id: c.id, cardUid: c.cardUid, label: c.label })),
    biometrics: {
      enrolled: Boolean(bio),
      consentGiven: Boolean(bio?.consentGiven),
      consentAt: bio?.consentAt ?? null,
    },
  };
}

export function demoGetTrainerOverview(trainerIdInput: string): TrainerOverviewData {
  const s = getDemoStore();
  let trainer = s.users.find((u) => u.id === trainerIdInput && u.role === "trainer");
  if (!trainer) {
    trainer = s.users.find((u) => u.role === "trainer" && u.isActive) || s.users[0];
  }
  const meta = s.staffMeta.get(trainer.id);
  const lastShift = s.attendance
    .filter((a) => a.userId === trainer.id && (a.direction === "in" || a.direction === "out"))
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];

  const monthPrefix = new Date().toISOString().slice(0, 7);
  const assignedMembers = s.users
    .filter((u) => u.role === "member" && s.memberProfiles.get(u.id)?.assignedTrainerId === trainer.id)
    .map((u) => {
      const mp = s.memberProfiles.get(u.id)!;
      const visits = s.attendance.filter((a) => a.userId === u.id && a.direction === "in");
      return {
        userId: u.id,
        fullName: u.fullName,
        phone: u.phone,
        age: mp.age,
        goal: mp.goal,
        status: mp.status,
        expiresAt: mp.expiresAt,
        visitsThisMonth: visits.filter((v) => v.recordedAt.slice(0, 7) === monthPrefix).length,
        lastVisitAt: visits.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0]?.recordedAt ?? null,
        ptSessionsLeft: Math.max(0, mp.ptSessionsTotal - mp.ptSessionsUsed),
        ptSessionsTotal: mp.ptSessionsTotal,
      };
    });

  const sessions = s.sessions
    .filter((se) => se.trainerId === trainer.id)
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor))
    .map((se) => ({
      id: se.id,
      memberId: se.memberId,
      memberName: s.users.find((u) => u.id === se.memberId)?.fullName || "Member",
      scheduledFor: se.scheduledFor,
      title: se.title,
      status: se.status,
      workoutNotes: se.workoutNotes,
    }));

  const todayStr = new Date().toISOString().slice(0, 10);
  return {
    trainer: {
      id: trainer.id,
      fullName: trainer.fullName,
      specialty: meta?.specialty ?? null,
      shiftLabel: meta?.shiftLabel ?? null,
      onShift: lastShift?.direction === "in",
      clockedInAt: lastShift?.direction === "in" ? lastShift.recordedAt : null,
    },
    stats: {
      assignedMembersCount: assignedMembers.length,
      sessionsTodayCount: sessions.filter((x) => x.scheduledFor.slice(0, 10) === todayStr).length,
    },
    assignedMembers,
    sessions,
    clockLogs: s.attendance
      .filter((a) => a.userId === trainer.id)
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .slice(0, 12)
      .map((a) => ({ id: a.id, direction: a.direction, method: a.method, recordedAt: a.recordedAt })),
  };
}

export function demoGetFrontDeskOverview(): FrontDeskOverviewData {
  const s = getDemoStore();
  const todayStr = new Date().toISOString().slice(0, 10);
  const memberUsers = s.users.filter((u) => u.role === "member" && u.isActive);

  const isInside = (uid: string) => {
    const last = s.attendance
      .filter((a) => a.userId === uid && (a.direction === "in" || a.direction === "out") && a.recordedAt.slice(0, 10) === todayStr)
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
    return last?.direction === "in";
  };

  const openAlerts = s.alerts.filter((a) => !a.isResolved);

  return {
    stats: {
      insideNow: memberUsers.filter((u) => isInside(u.id)).length,
      expiredAlertsCount: openAlerts.length,
      trialPassesActive: s.inquiries.filter((i) => i.status === "trial_active").length,
    },
    alerts: openAlerts.map((a) => ({
      id: a.id,
      userId: a.userId,
      userName: s.users.find((u) => u.id === a.userId)?.fullName || "Member",
      alertType: a.alertType,
      message: a.message,
      createdAt: a.createdAt,
    })),
    liveFeed: s.attendance
      .slice()
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .slice(0, 25)
      .map((a) => ({
        id: a.id,
        userId: a.userId,
        userName: s.users.find((u) => u.id === a.userId)?.fullName || "User",
        actorRole: a.actorRole,
        direction: a.direction,
        method: a.method,
        denialReason: a.denialReason,
        recordedAt: a.recordedAt,
      })),
    members: memberUsers.map((u) => {
      const mp = s.memberProfiles.get(u.id)!;
      const plan = s.plans.find((p) => p.id === mp.planId);
      const trainer = mp.assignedTrainerId ? s.users.find((t) => t.id === mp.assignedTrainerId) : null;
      const nfc = s.nfcCredentials.find((c) => c.userId === u.id && c.isActive);
      return {
        userId: u.id,
        fullName: u.fullName,
        email: u.email,
        phone: u.phone,
        age: mp.age,
        goal: mp.goal,
        status: mp.status,
        expiresAt: mp.expiresAt,
        frozenUntil: mp.frozenUntil,
        planId: mp.planId,
        planName: plan?.name ?? null,
        trainerId: mp.assignedTrainerId,
        trainerName: trainer?.fullName ?? null,
        nfcUid: nfc?.cardUid ?? null,
        faceEnrolled: Boolean(s.biometrics.get(u.id)?.consentGiven),
        insideNow: isInside(u.id),
      };
    }),
    payments: s.payments
      .slice()
      .sort((a, b) => (b.paidAt || b.createdAt).localeCompare(a.paidAt || a.createdAt))
      .map((p) => ({
        id: p.id,
        receiptNumber: p.receiptNumber,
        memberId: p.memberId,
        memberName: s.users.find((u) => u.id === p.memberId)?.fullName || "Member",
        planName: s.plans.find((pl) => pl.id === p.planId)?.name ?? null,
        amountInr: p.amountInr,
        method: p.method,
        status: p.status,
        paidAt: p.paidAt,
        dueDate: p.dueDate,
        notes: p.notes,
      })),
    inquiries: s.inquiries.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    plans: s.plans
      .filter((p) => p.is_active)
      .map((p) => ({
        id: p.id,
        name: p.name,
        priceInr: p.price_inr,
        durationDays: p.duration_days,
        ptSessionsIncluded: p.pt_sessions_included,
        freezeDaysAllowed: p.freeze_days_allowed,
      })),
    trainers: s.users
      .filter((u) => u.role === "trainer" && u.isActive)
      .map((t) => ({ id: t.id, fullName: t.fullName })),
  };
}

export function demoGetAdminOverview(): AdminOverviewData {
  const s = getDemoStore();
  const todayStr = new Date().toISOString().slice(0, 10);
  const in7Days = daysFromNow(7);
  const monthPrefix = todayStr.slice(0, 7);

  const activeMembers = Array.from(s.memberProfiles.values()).filter((m) => m.status === "active").length;
  const monthRevenueInr = s.payments
    .filter((p) => p.status === "paid" && (p.paidAt || "").slice(0, 7) === monthPrefix)
    .reduce((acc, p) => acc + p.amountInr, 0);

  const upcomingRenewals = s.users
    .filter((u) => u.role === "member" && u.isActive)
    .map((u) => {
      const mp = s.memberProfiles.get(u.id)!;
      return { u, mp };
    })
    .filter(({ mp }) => mp.status === "active" && mp.expiresAt >= todayStr && mp.expiresAt <= in7Days)
    .map(({ u, mp }) => ({
      userId: u.id,
      fullName: u.fullName,
      phone: u.phone,
      planName: s.plans.find((p) => p.id === mp.planId)?.name ?? null,
      expiresAt: mp.expiresAt,
      daysLeft: Math.max(0, Math.round((Date.parse(mp.expiresAt) - Date.parse(todayStr)) / 86_400_000)),
    }));

  const overdueDues = s.payments
    .filter((p) => p.status === "due")
    .map((p) => ({
      paymentId: p.id,
      memberId: p.memberId,
      fullName: s.users.find((u) => u.id === p.memberId)?.fullName || "Member",
      amountInr: p.amountInr,
      dueDate: p.dueDate,
      daysLate: p.dueDate ? Math.max(0, Math.round((Date.parse(todayStr) - Date.parse(p.dueDate)) / 86_400_000)) : 0,
      notes: p.notes,
    }));

  const colors = ["#FF7A2F", "#4B1D7A", "#1F9D6B"];
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const sevenDaysAgo = Date.now() - 7 * 86_400_000;
  for (const a of s.attendance) {
    if (a.direction !== "in") continue;
    const ms = Date.parse(a.recordedAt);
    if (ms >= sevenDaysAgo) {
      const jsDay = new Date(ms).getDay(); // 0 Sun..6 Sat
      const idx = jsDay === 0 ? 6 : jsDay - 1;
      counts[idx]++;
    }
  }
  const weeklyAttendance = weekdays.map((dayLabel, idx) => ({
    dayLabel,
    count: counts[idx],
    color: colors[idx % colors.length],
  }));

  const staffUsers = s.users.filter((u) => u.role !== "member");

  return {
    stats: {
      activeMembers,
      monthRevenueInr,
      monthLabel: new Date().toLocaleDateString("en-IN", { month: "long" }),
      upcomingRenewals7d: upcomingRenewals.length,
      overdueDuesTotalInr: overdueDues.reduce((a, b) => a + b.amountInr, 0),
      nfcCardsAssigned: s.nfcCredentials.filter((c) => c.isActive).length,
      faceProfilesEnrolled: Array.from(s.biometrics.values()).filter((b) => b.consentGiven).length,
      staffCount: staffUsers.length,
      activePlansCount: s.plans.filter((p) => p.is_active).length,
    },
    weeklyAttendance,
    upcomingRenewals,
    overdueDues,
    payments: s.payments
      .slice()
      .sort((a, b) => (b.paidAt || b.createdAt).localeCompare(a.paidAt || a.createdAt))
      .map((p) => ({
        id: p.id,
        receiptNumber: p.receiptNumber,
        memberId: p.memberId,
        memberName: s.users.find((u) => u.id === p.memberId)?.fullName || "Member",
        planName: s.plans.find((pl) => pl.id === p.planId)?.name ?? null,
        amountInr: p.amountInr,
        method: p.method,
        status: p.status,
        paidAt: p.paidAt,
        dueDate: p.dueDate,
        notes: p.notes,
      })),
    plans: s.plans.slice(),
    staff: staffUsers.map((st) => {
      const meta = s.staffMeta.get(st.id);
      return {
        id: st.id,
        fullName: st.fullName,
        email: st.email,
        phone: st.phone,
        role: st.role,
        isActive: st.isActive,
        specialty: meta?.specialty ?? null,
        shiftLabel: meta?.shiftLabel ?? null,
        permissions: meta?.permissions ?? defaultStaffPerms(st.role),
      };
    }),
    hardwareUsers: s.users
      .filter((u) => u.isActive)
      .map((u) => ({
        id: u.id,
        fullName: u.fullName,
        role: u.role,
        phone: u.phone,
        nfcUid: s.nfcCredentials.find((c) => c.userId === u.id && c.isActive)?.cardUid ?? null,
        faceEnrolled: Boolean(s.biometrics.get(u.id)?.consentGiven),
        consentAt: s.biometrics.get(u.id)?.consentAt ?? null,
      })),
    devices: s.devices.map((d) => ({ ...d })),
    settings: { ...s.settings },
  };
}

export function demoCreateInquiry(input: {
  name: string;
  phone: string;
  email: string | null;
  interest: string;
  notes: string | null;
  source: "website" | "walk_in";
  forceTrial?: boolean;
}) {
  const s = getDemoStore();
  const isTrial = input.forceTrial ?? input.interest.toLowerCase().includes("trial");
  const trialDays = s.settings.trial_days;
  const trialPassCode = isTrial ? `TRIAL-${randomInt(1000, 9999)}` : null;
  const trialExpiresAt = isTrial ? daysFromNow(Math.max(1, trialDays - 1)) : null;

  const row: DemoInquiry = {
    id: randomUUID(),
    name: input.name,
    phone: input.phone,
    email: input.email,
    interest: input.interest,
    source: input.source,
    status: isTrial ? "trial_active" : "new",
    trialPassCode,
    trialDay: isTrial ? 1 : 0,
    trialExpiresAt,
    notes: input.notes,
    createdAt: new Date().toISOString(),
  };
  s.inquiries.unshift(row);
  return { row, trialDays };
}

export function demoGetFirstTrainerId(): string | null {
  const s = getDemoStore();
  return s.users.find((u) => u.role === "trainer" && u.isActive)?.id ?? null;
}

export function demoFindNfcUser(cardUid: string) {
  const s = getDemoStore();
  const normalized = cardUid.trim().toUpperCase();
  const cred = s.nfcCredentials.find((c) => c.cardUid.toUpperCase() === normalized);
  if (!cred) return null;
  const user = s.users.find((u) => u.id === cred.userId);
  if (!user) return null;
  return {
    user_id: user.id,
    full_name: user.fullName,
    role: user.role,
    user_active: user.isActive,
    cred_active: cred.isActive,
    card_uid: cred.cardUid,
  };
}

export function demoEnrollNfc(params: {
  userId: string;
  cardUid: string;
  label: string;
  readerType: "web_nfc" | "usb_hid" | "network_reader" | "simulator";
}): { ok: true } | { conflict: true } {
  const s = getDemoStore();
  const cardUid = params.cardUid.trim().toUpperCase();
  const conflict = s.nfcCredentials.find(
    (c) => c.cardUid.toUpperCase() === cardUid && c.userId !== params.userId
  );
  if (conflict) return { conflict: true };

  const existing = s.nfcCredentials.find(
    (c) => c.cardUid.toUpperCase() === cardUid && c.userId === params.userId
  );
  if (existing) {
    existing.isActive = true;
    existing.label = params.label;
    existing.readerType = params.readerType;
  } else {
    s.nfcCredentials.push({
      id: randomUUID(),
      userId: params.userId,
      cardUid,
      label: params.label,
      readerType: params.readerType,
      isActive: true,
    });
  }
  return { ok: true };
}

export function demoRemoveNfc(cardUid: string) {
  const s = getDemoStore();
  const normalized = cardUid.trim().toUpperCase();
  const idx = s.nfcCredentials.findIndex((c) => c.cardUid.toUpperCase() === normalized);
  if (idx >= 0) {
    s.nfcCredentials.splice(idx, 1);
  }
}

export function demoFindNetworkReaderDevice(readerKey: string) {
  const s = getDemoStore();
  const hash = sha256Hex(readerKey);
  return (
    s.devices.find((d) => d.deviceType === "network_reader" && d.apiKeyHash === hash) ?? null
  );
}

export function demoTouchDeviceHeartbeat(deviceId: string) {
  const s = getDemoStore();
  const d = s.devices.find((dev) => dev.id === deviceId);
  if (d) d.lastHeartbeatAt = new Date().toISOString();
}

export function demoGetRecentAttendanceEvents(limit = 12) {
  const s = getDemoStore();
  return s.attendance
    .slice()
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .slice(0, limit)
    .map((al) => ({
      id: al.id,
      full_name: s.users.find((u) => u.id === al.userId)?.fullName || "User",
      actor_role: al.actorRole,
      direction: al.direction,
      method: al.method,
      denial_reason: al.denialReason,
      recorded_at: al.recordedAt,
      device_name: al.deviceId
        ? s.devices.find((d) => d.id === al.deviceId)?.name ?? null
        : null,
    }));
}

export function demoRegisterMember(input: {
  fullName: string;
  phone: string;
  email: string | null;
  password: string;
  age?: number;
  goal?: string;
  planId?: number;
  trainerId?: string;
  paymentMethod?: "UPI" | "Cash" | "Card";
  paymentStatus?: "paid" | "due";
  nfcUid?: string;
  inquiryId?: string;
}) {
  const s = getDemoStore();
  const plan = input.planId
    ? s.plans.find((p) => p.id === input.planId)
    : s.plans.filter((p) => p.is_active).sort((a, b) => a.sort_order - b.sort_order)[0];
  if (!plan) throw new Error("No active plan found.");

  const dup = s.users.find(
    (u) =>
      u.phone === input.phone ||
      (input.email && u.email?.toLowerCase() === input.email.toLowerCase())
  );
  if (dup) throw new Error("A member or user with this phone or email already exists.");

  const nowIso = new Date().toISOString();
  const userId = randomUUID();
  s.users.push({
    id: userId,
    fullName: input.fullName,
    email: input.email,
    phone: input.phone,
    passwordHash: hashPassword(input.password),
    role: "member",
    isActive: true,
    createdAt: nowIso,
  });

  const startsAt = nowIso.slice(0, 10);
  const expiresAt = daysFromNow(plan.duration_days);
  s.memberProfiles.set(userId, {
    userId,
    age: input.age ? Number(input.age) : null,
    goal: (input.goal || "Strength").trim(),
    assignedTrainerId: input.trainerId || null,
    planId: plan.id,
    status: "active",
    startsAt,
    expiresAt,
    frozenUntil: null,
    freezeDaysUsed: 0,
    ptSessionsTotal: plan.pt_sessions_included,
    ptSessionsUsed: 0,
  });

  const payStatus = input.paymentStatus === "due" ? "due" : "paid";
  s.payments.unshift({
    id: randomUUID(),
    receiptNumber: `RCP-${new Date().getFullYear()}-${randomInt(1000, 9999)}`,
    memberId: userId,
    planId: plan.id,
    amountInr: plan.price_inr,
    method: input.paymentMethod || "UPI",
    status: payStatus,
    paidAt: payStatus === "paid" ? nowIso : null,
    dueDate: payStatus === "due" ? startsAt : null,
    notes: `${plan.name} registration`,
    createdAt: nowIso,
  });

  if (input.nfcUid && input.nfcUid.trim()) {
    s.nfcCredentials.push({
      id: randomUUID(),
      userId,
      cardUid: input.nfcUid.trim().toUpperCase(),
      label: `${input.fullName} Keycard`,
      readerType: "usb_hid",
      isActive: true,
    });
  }

  if (input.inquiryId) {
    const inq = s.inquiries.find((i) => i.id === input.inquiryId);
    if (inq) inq.status = "converted";
  }

  return userId;
}

export function demoRenewMember(input: {
  memberId: string;
  planId?: number;
  method?: "UPI" | "Cash" | "Card";
  recordPayment?: boolean;
}) {
  const s = getDemoStore();
  const mp = s.memberProfiles.get(input.memberId);
  if (!mp) throw new Error("Member profile not found.");

  const targetPlanId = input.planId ?? mp.planId;
  const plan = s.plans.find((p) => p.id === targetPlanId);
  if (!plan) throw new Error("Plan not found.");

  const today = new Date().toISOString().slice(0, 10);
  const baseDate =
    mp.expiresAt > today ? new Date(mp.expiresAt + "T00:00:00") : new Date();
  baseDate.setDate(baseDate.getDate() + plan.duration_days);
  const newExpiry = baseDate.toISOString().slice(0, 10);

  mp.planId = plan.id;
  mp.status = "active";
  mp.expiresAt = newExpiry;
  mp.frozenUntil = null;
  mp.ptSessionsTotal += plan.pt_sessions_included;

  if (input.recordPayment !== false) {
    const nowIso = new Date().toISOString();
    const method = input.method || "UPI";
    for (const p of s.payments) {
      if (p.memberId === input.memberId && p.status === "due") {
        p.status = "paid";
        p.paidAt = nowIso;
        p.method = method;
      }
    }
    s.payments.unshift({
      id: randomUUID(),
      receiptNumber: `RCP-${new Date().getFullYear()}-${randomInt(1000, 9999)}`,
      memberId: input.memberId,
      planId: plan.id,
      amountInr: plan.price_inr,
      method,
      status: "paid",
      paidAt: nowIso,
      dueDate: null,
      notes: `${plan.name} renewal`,
      createdAt: nowIso,
    });
  }

  for (const alert of s.alerts) {
    if (alert.userId === input.memberId && !alert.isResolved) {
      alert.isResolved = true;
    }
  }

  return { newExpiry, planName: plan.name };
}

export function demoFreezeMember(input: {
  memberId: string;
  action: "freeze" | "unfreeze";
  days: number;
}) {
  const s = getDemoStore();
  const mp = s.memberProfiles.get(input.memberId);
  if (!mp) throw new Error("Member profile not found.");

  if (input.action === "unfreeze") {
    mp.status = "active";
    mp.frozenUntil = null;
    return;
  }

  const nextExpiry = new Date(mp.expiresAt + "T00:00:00");
  nextExpiry.setDate(nextExpiry.getDate() + input.days);
  mp.status = "frozen";
  mp.frozenUntil = daysFromNow(input.days);
  mp.expiresAt = nextExpiry.toISOString().slice(0, 10);
  mp.freezeDaysUsed += input.days;
}

export function demoRecordPayment(input: {
  paymentId?: string;
  memberId?: string;
  planId?: number | null;
  amountInr?: number;
  method?: "UPI" | "Cash" | "Card";
  status?: "paid" | "due";
  notes?: string;
}) {
  const s = getDemoStore();
  if (input.paymentId) {
    const existing = s.payments.find((p) => p.id === input.paymentId);
    if (existing) {
      existing.status = "paid";
      existing.paidAt = new Date().toISOString();
      if (input.method) existing.method = input.method;
    }
    return { updated: true as const };
  }

  const status = input.status === "due" ? "due" : "paid";
  const prefix = status === "paid" ? "RCP" : "DUE";
  const receiptNumber = `${prefix}-${new Date().getFullYear()}-${randomInt(1000, 9999)}`;
  const nowIso = new Date().toISOString();
  const id = randomUUID();
  s.payments.unshift({
    id,
    receiptNumber,
    memberId: input.memberId!,
    planId: input.planId ?? null,
    amountInr: Math.round(Number(input.amountInr)),
    method: input.method || "UPI",
    status,
    paidAt: status === "paid" ? nowIso : null,
    dueDate: status === "due" ? nowIso.slice(0, 10) : null,
    notes: (input.notes || "Desk payment").trim(),
    createdAt: nowIso,
  });
  return { updated: false as const, id, receiptNumber };
}

export function demoResolveAlert(alertId: string) {
  const s = getDemoStore();
  const alert = s.alerts.find((a) => a.id === alertId);
  if (alert) alert.isResolved = true;
}

export function demoUpdateInquiry(input: {
  id: string;
  action?: "issue_trial" | "advance_day" | "update_status";
  status?: DemoInquiry["status"];
}) {
  const s = getDemoStore();
  const inq = s.inquiries.find((i) => i.id === input.id);
  if (!inq) return;

  if (input.action === "issue_trial") {
    inq.status = "trial_active";
    if (!inq.trialPassCode) {
      inq.trialPassCode = `TRIAL-${randomInt(1000, 9999)}`;
    }
    inq.trialDay = Math.max(inq.trialDay, 1);
    inq.trialExpiresAt = daysFromNow(Math.max(1, s.settings.trial_days - 1));
    return;
  }

  if (input.action === "advance_day") {
    inq.trialDay += 1;
    return;
  }

  if (input.status) {
    inq.status = input.status;
  }
}

export function demoCreateSession(input: {
  trainerId: string;
  memberId: string;
  scheduledFor: string;
  title: string;
  workoutNotes: string | null;
}) {
  const s = getDemoStore();
  const id = randomUUID();
  s.sessions.push({
    id,
    trainerId: input.trainerId,
    memberId: input.memberId,
    scheduledFor: input.scheduledFor,
    title: input.title,
    status: "upcoming",
    workoutNotes: input.workoutNotes,
  });
  return id;
}

export function demoUpdateSession(input: {
  id: string;
  actorId: string;
  actorRole: UserRole;
  status?: DemoSession["status"];
  workoutNotes?: string;
}) {
  const s = getDemoStore();
  const row = s.sessions.find((sess) => sess.id === input.id);
  if (!row) throw new Error("Training session not found.");
  if (input.actorRole === "trainer" && row.trainerId !== input.actorId) {
    throw new Error("Cannot edit another trainer's session.");
  }

  const prevStatus = row.status;
  const nextStatus = input.status || row.status;
  row.status = nextStatus;
  if (input.workoutNotes !== undefined) {
    row.workoutNotes = input.workoutNotes;
  }

  if (prevStatus !== "done" && nextStatus === "done") {
    const mp = s.memberProfiles.get(row.memberId);
    if (mp) {
      mp.ptSessionsUsed = Math.min(mp.ptSessionsTotal, mp.ptSessionsUsed + 1);
    }
  }
}

export function demoCreatePlan(input: {
  name: string;
  slug: string;
  priceInr: number;
  billingLabel: string;
  durationDays: number;
  ptSessionsIncluded: number;
  freezeDaysAllowed: number;
  features: string[];
  cardTheme: "white" | "tangerine" | "violet";
}) {
  const s = getDemoStore();
  const id = s.nextPlanId++;
  s.plans.push({
    id,
    slug: `${input.slug}-${Date.now().toString().slice(-4)}`,
    name: input.name,
    price_inr: input.priceInr,
    billing_label: input.billingLabel,
    duration_days: input.durationDays,
    pt_sessions_included: input.ptSessionsIncluded,
    freeze_days_allowed: input.freezeDaysAllowed,
    features: input.features,
    card_theme: input.cardTheme,
    is_active: true,
    sort_order: 10,
  });
  return id;
}

export function demoUpdatePlan(
  id: number,
  input: {
    name?: string;
    priceInr?: number;
    billingLabel?: string;
    durationDays?: number;
    ptSessionsIncluded?: number;
    freezeDaysAllowed?: number;
    features?: string[];
    cardTheme?: "white" | "tangerine" | "violet";
    isActive?: boolean;
  }
) {
  const s = getDemoStore();
  const plan = s.plans.find((p) => p.id === id);
  if (!plan) return;
  if (input.name !== undefined) plan.name = input.name.trim();
  if (input.priceInr !== undefined) plan.price_inr = Math.max(0, Number(input.priceInr));
  if (input.billingLabel !== undefined) plan.billing_label = input.billingLabel.trim();
  if (input.durationDays !== undefined) plan.duration_days = Math.max(1, Number(input.durationDays));
  if (input.ptSessionsIncluded !== undefined) plan.pt_sessions_included = Math.max(0, Number(input.ptSessionsIncluded));
  if (input.freezeDaysAllowed !== undefined) plan.freeze_days_allowed = Math.max(0, Number(input.freezeDaysAllowed));
  if (input.features !== undefined) plan.features = input.features;
  if (input.cardTheme !== undefined) plan.card_theme = input.cardTheme;
  if (input.isActive !== undefined) plan.is_active = input.isActive;
}

export function demoCreateStaff(input: {
  fullName: string;
  email: string | null;
  phone: string;
  password: string;
  role: "admin" | "front_desk" | "trainer";
  specialty: string | null;
  shiftLabel: string | null;
  permissions: Partial<StaffPermissions>;
}) {
  const s = getDemoStore();
  const dup = s.users.find(
    (u) =>
      u.phone === input.phone ||
      (input.email && u.email?.toLowerCase() === input.email.toLowerCase())
  );
  if (dup) throw new Error("A user with this phone or email already exists.");

  const id = randomUUID();
  s.users.push({
    id,
    fullName: input.fullName,
    email: input.email,
    phone: input.phone,
    passwordHash: hashPassword(input.password),
    role: input.role,
    isActive: true,
    createdAt: new Date().toISOString(),
  });

  const isFD = input.role === "front_desk" || input.role === "admin";
  const p = input.permissions;
  s.staffMeta.set(id, {
    permissions: {
      can_register_members: p.can_register_members ?? isFD,
      can_log_payments: p.can_log_payments ?? isFD,
      can_freeze_renew: p.can_freeze_renew ?? isFD,
      can_enroll_hardware: p.can_enroll_hardware ?? isFD,
      can_manage_trials: p.can_manage_trials ?? isFD,
      can_override_access: p.can_override_access ?? input.role === "admin",
      can_manage_plans: p.can_manage_plans ?? input.role === "admin",
      can_manage_staff: p.can_manage_staff ?? input.role === "admin",
    },
    specialty: input.specialty,
    shiftLabel: input.shiftLabel,
  });
  return id;
}

export function demoUpdateStaff(
  id: string,
  input: {
    role?: "admin" | "front_desk" | "trainer";
    isActive?: boolean;
    specialty?: string;
    shiftLabel?: string;
    permissions?: Partial<StaffPermissions>;
  }
) {
  const s = getDemoStore();
  const u = s.users.find((user) => user.id === id);
  if (!u) return;
  if (input.role !== undefined) u.role = input.role;
  if (input.isActive !== undefined) u.isActive = input.isActive;

  if (input.permissions || input.specialty !== undefined || input.shiftLabel !== undefined) {
    const current = s.staffMeta.get(id) ?? {
      permissions: defaultStaffPerms(u.role),
      specialty: null,
      shiftLabel: null,
    };
    s.staffMeta.set(id, {
      permissions: { ...current.permissions, ...(input.permissions ?? {}) },
      specialty: input.specialty !== undefined ? input.specialty : current.specialty,
      shiftLabel: input.shiftLabel !== undefined ? input.shiftLabel : current.shiftLabel,
    });
  }
}

export function demoUpdateSettings(input: {
  gymName?: string;
  tagline?: string;
  address?: string;
  phone?: string;
  weekdayHours?: string;
  sundayHours?: string;
  trialDays?: number;
  accessRule?: "block_expired" | "warn_only" | "grace_3d";
  faceLivenessRequired?: boolean;
  faceMinConfidence?: number;
}) {
  const s = getDemoStore();
  if (input.gymName !== undefined) s.settings.gym_name = input.gymName.trim();
  if (input.tagline !== undefined) s.settings.tagline = input.tagline.trim();
  if (input.address !== undefined) s.settings.address = input.address.trim();
  if (input.phone !== undefined) s.settings.phone = input.phone.trim();
  if (input.weekdayHours !== undefined) s.settings.weekday_hours = input.weekdayHours.trim();
  if (input.sundayHours !== undefined) s.settings.sunday_hours = input.sundayHours.trim();
  if (input.trialDays !== undefined) s.settings.trial_days = Math.max(1, Number(input.trialDays));
  if (input.accessRule !== undefined) s.settings.access_rule = input.accessRule;
  if (input.faceLivenessRequired !== undefined) s.settings.face_liveness_required = input.faceLivenessRequired;
  if (input.faceMinConfidence !== undefined) {
    s.settings.face_min_confidence = Math.min(0.99, Math.max(0.5, Number(input.faceMinConfidence)));
  }
}

export function demoCreateDevice(input: {
  name: string;
  deviceType: "web_nfc" | "usb_hid" | "network_reader" | "face_kiosk";
  location: string;
  endpointOrPort: string | null;
}) {
  const s = getDemoStore();
  const rawKey =
    input.deviceType === "network_reader" ? `idk_${randomBytes(12).toString("hex")}` : null;
  const keyHash = rawKey ? sha256Hex(rawKey) : null;
  const id = randomUUID();
  s.devices.push({
    id,
    name: input.name,
    deviceType: input.deviceType,
    location: input.location,
    endpointOrPort: input.endpointOrPort,
    apiKeyHash: keyHash,
    isActive: true,
    lastHeartbeatAt: new Date().toISOString(),
  });
  return { id, generatedApiKey: rawKey };
}

export function demoUpdateDevice(id: string, isActive?: boolean) {
  const s = getDemoStore();
  const d = s.devices.find((dev) => dev.id === id);
  if (d && isActive !== undefined) {
    d.isActive = isActive;
  }
}
