import { query, queryOne } from "@/db/pool";
import { demoGetAdminOverview, isDemoStoreActive } from "@/db/demo-store";
import type { StaffPermissions, UserRole } from "@/lib/auth/session";
import { getPublicGymData, GymSettings, PlanRecord } from "./public";

export interface AdminOverviewData {
  stats: {
    activeMembers: number;
    monthRevenueInr: number;
    monthLabel: string;
    upcomingRenewals7d: number;
    overdueDuesTotalInr: number;
    nfcCardsAssigned: number;
    faceProfilesEnrolled: number;
    staffCount: number;
    activePlansCount: number;
  };
  weeklyAttendance: Array<{
    dayLabel: string;
    count: number;
    color: string;
  }>;
  upcomingRenewals: Array<{
    userId: string;
    fullName: string;
    phone: string;
    planName: string | null;
    expiresAt: string;
    daysLeft: number;
  }>;
  overdueDues: Array<{
    paymentId: string;
    memberId: string;
    fullName: string;
    amountInr: number;
    dueDate: string | null;
    daysLate: number;
    notes: string | null;
  }>;
  payments: Array<{
    id: string;
    receiptNumber: string;
    memberId: string;
    memberName: string;
    planName: string | null;
    amountInr: number;
    method: string;
    status: "paid" | "due";
    paidAt: string | null;
    dueDate: string | null;
    notes: string | null;
  }>;
  plans: PlanRecord[];
  staff: Array<{
    id: string;
    fullName: string;
    email: string | null;
    phone: string;
    role: UserRole;
    isActive: boolean;
    specialty: string | null;
    shiftLabel: string | null;
    permissions: StaffPermissions;
  }>;
  hardwareUsers: Array<{
    id: string;
    fullName: string;
    role: UserRole;
    phone: string;
    nfcUid: string | null;
    faceEnrolled: boolean;
    consentAt: string | null;
  }>;
  devices: Array<{
    id: string;
    name: string;
    deviceType: string;
    location: string;
    endpointOrPort: string | null;
    isActive: boolean;
    lastHeartbeatAt: string | null;
  }>;
  settings: GymSettings;
}

const CHART_COLORS = ["#FF7A2F", "#4B1D7A", "#1F9D6B"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export async function getAdminOverview(): Promise<AdminOverviewData> {
  if (isDemoStoreActive()) {
    return demoGetAdminOverview();
  }
  const { settings } = await getPublicGymData();

  const activeRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM member_profiles WHERE status = 'active'`
  );

  const revenueRow = await queryOne<{ total: number }>(
    `SELECT COALESCE(SUM(amount_inr), 0)::int AS total
     FROM payments
     WHERE status = 'paid'
       AND paid_at >= date_trunc('month', CURRENT_DATE)`
  );

  const renewalsRows = await query<{
    user_id: string;
    full_name: string;
    phone: string;
    plan_name: string | null;
    expires_at: string;
    days_left: number;
  }>(
    `SELECT u.id AS user_id, u.full_name, u.phone, p.name AS plan_name,
            mp.expires_at::text, (mp.expires_at - CURRENT_DATE)::int AS days_left
     FROM member_profiles mp
     JOIN users u ON u.id = mp.user_id
     LEFT JOIN plans p ON p.id = mp.plan_id
     WHERE u.is_active = true
       AND mp.status = 'active'
       AND mp.expires_at BETWEEN CURRENT_DATE AND (CURRENT_DATE + INTERVAL '7 days')
     ORDER BY mp.expires_at ASC`
  );

  const overdueRows = await query<{
    payment_id: string;
    member_id: string;
    full_name: string;
    amount_inr: number;
    due_date: string | null;
    days_late: number;
    notes: string | null;
  }>(
    `SELECT pay.id AS payment_id, pay.member_id, u.full_name, pay.amount_inr,
            pay.due_date::text,
            GREATEST(0, COALESCE((CURRENT_DATE - pay.due_date)::int, 0)) AS days_late,
            pay.notes
     FROM payments pay
     JOIN users u ON u.id = pay.member_id
     WHERE pay.status = 'due'
     ORDER BY pay.due_date ASC NULLS LAST`
  );

  const overdueTotal = overdueRows.reduce((acc, r) => acc + r.amount_inr, 0);

  const nfcCountRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM nfc_credentials WHERE is_active = true`
  );
  const faceCountRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM biometric_profiles WHERE consent_given = true`
  );

  // Weekly attendance bars Mon..Sun from last 7 days
  const attByDow = await query<{ iso_dow: number; cnt: number }>(
    `SELECT EXTRACT(ISODOW FROM recorded_at)::int AS iso_dow, COUNT(*)::int AS cnt
     FROM attendance_logs
     WHERE direction = 'in'
       AND recorded_at >= NOW() - INTERVAL '7 days'
     GROUP BY iso_dow`
  );
  const dowMap = new Map(attByDow.map((r) => [r.iso_dow, r.cnt]));
  const weeklyAttendance = WEEKDAYS.map((dayLabel, idx) => ({
    dayLabel,
    count: dowMap.get(idx + 1) ?? 0,
    color: CHART_COLORS[idx % CHART_COLORS.length],
  }));

  const payments = await query<{
    id: string;
    receipt_number: string;
    member_id: string;
    member_name: string;
    plan_name: string | null;
    amount_inr: number;
    method: string;
    status: "paid" | "due";
    paid_at: string | null;
    due_date: string | null;
    notes: string | null;
  }>(
    `SELECT pay.id, pay.receipt_number, pay.member_id, u.full_name AS member_name,
            pl.name AS plan_name, pay.amount_inr, pay.method, pay.status,
            pay.paid_at::text, pay.due_date::text, pay.notes
     FROM payments pay
     JOIN users u ON u.id = pay.member_id
     LEFT JOIN plans pl ON pl.id = pay.plan_id
     ORDER BY COALESCE(pay.paid_at, pay.created_at) DESC
     LIMIT 40`
  );

  const plans = await query<PlanRecord>(
    `SELECT id, slug, name, price_inr, billing_label, duration_days,
            pt_sessions_included, freeze_days_allowed, features, card_theme,
            is_active, sort_order
     FROM plans ORDER BY sort_order ASC, id ASC`
  );

  const staffRows = await query<{
    id: string;
    full_name: string;
    email: string | null;
    phone: string;
    role: UserRole;
    is_active: boolean;
    specialty: string | null;
    shift_label: string | null;
    can_register_members: boolean | null;
    can_log_payments: boolean | null;
    can_freeze_renew: boolean | null;
    can_enroll_hardware: boolean | null;
    can_manage_trials: boolean | null;
    can_override_access: boolean | null;
    can_manage_plans: boolean | null;
    can_manage_staff: boolean | null;
  }>(
    `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active,
            sp.specialty, sp.shift_label,
            sp.can_register_members, sp.can_log_payments, sp.can_freeze_renew,
            sp.can_enroll_hardware, sp.can_manage_trials, sp.can_override_access,
            sp.can_manage_plans, sp.can_manage_staff
     FROM users u
     LEFT JOIN staff_permissions sp ON sp.user_id = u.id
     WHERE u.role IN ('admin', 'front_desk', 'trainer')
     ORDER BY CASE u.role WHEN 'admin' THEN 1 WHEN 'front_desk' THEN 2 ELSE 3 END, u.full_name ASC`
  );

  const hardwareUsers = await query<{
    id: string;
    full_name: string;
    role: UserRole;
    phone: string;
    nfc_uid: string | null;
    face_enrolled: boolean;
    consent_at: string | null;
  }>(
    `SELECT u.id, u.full_name, u.role, u.phone,
            (SELECT card_uid FROM nfc_credentials nc WHERE nc.user_id = u.id AND nc.is_active = true LIMIT 1) AS nfc_uid,
            (bp.user_id IS NOT NULL AND bp.consent_given = true) AS face_enrolled,
            bp.consent_at::text
     FROM users u
     LEFT JOIN biometric_profiles bp ON bp.user_id = u.id
     WHERE u.is_active = true
     ORDER BY u.role ASC, u.full_name ASC`
  );

  const devices = await query<{
    id: string;
    name: string;
    device_type: string;
    location: string;
    endpoint_or_port: string | null;
    is_active: boolean;
    last_heartbeat_at: string | null;
  }>(
    `SELECT id, name, device_type, location, endpoint_or_port, is_active, last_heartbeat_at::text
     FROM hardware_devices ORDER BY created_at ASC`
  );

  const monthLabel = new Date().toLocaleDateString("en-IN", { month: "long" });

  return {
    stats: {
      activeMembers: activeRow?.cnt ?? 0,
      monthRevenueInr: revenueRow?.total ?? 0,
      monthLabel,
      upcomingRenewals7d: renewalsRows.length,
      overdueDuesTotalInr: overdueTotal,
      nfcCardsAssigned: nfcCountRow?.cnt ?? 0,
      faceProfilesEnrolled: faceCountRow?.cnt ?? 0,
      staffCount: staffRows.length,
      activePlansCount: plans.filter((p) => p.is_active).length,
    },
    weeklyAttendance,
    upcomingRenewals: renewalsRows.map((r) => ({
      userId: r.user_id,
      fullName: r.full_name,
      phone: r.phone,
      planName: r.plan_name,
      expiresAt: r.expires_at,
      daysLeft: r.days_left,
    })),
    overdueDues: overdueRows.map((o) => ({
      paymentId: o.payment_id,
      memberId: o.member_id,
      fullName: o.full_name,
      amountInr: o.amount_inr,
      dueDate: o.due_date,
      daysLate: o.days_late,
      notes: o.notes,
    })),
    payments: payments.map((p) => ({
      id: p.id,
      receiptNumber: p.receipt_number,
      memberId: p.member_id,
      memberName: p.member_name,
      planName: p.plan_name,
      amountInr: p.amount_inr,
      method: p.method,
      status: p.status,
      paidAt: p.paid_at,
      dueDate: p.due_date,
      notes: p.notes,
    })),
    plans,
    staff: staffRows.map((s) => ({
      id: s.id,
      fullName: s.full_name,
      email: s.email,
      phone: s.phone,
      role: s.role,
      isActive: s.is_active,
      specialty: s.specialty,
      shiftLabel: s.shift_label,
      permissions: {
        can_register_members: s.role === "admin" || Boolean(s.can_register_members),
        can_log_payments: s.role === "admin" || Boolean(s.can_log_payments),
        can_freeze_renew: s.role === "admin" || Boolean(s.can_freeze_renew),
        can_enroll_hardware: s.role === "admin" || Boolean(s.can_enroll_hardware),
        can_manage_trials: s.role === "admin" || Boolean(s.can_manage_trials),
        can_override_access: s.role === "admin" || Boolean(s.can_override_access),
        can_manage_plans: s.role === "admin" || Boolean(s.can_manage_plans),
        can_manage_staff: s.role === "admin" || Boolean(s.can_manage_staff),
      },
    })),
    hardwareUsers: hardwareUsers.map((u) => ({
      id: u.id,
      fullName: u.full_name,
      role: u.role,
      phone: u.phone,
      nfcUid: u.nfc_uid,
      faceEnrolled: u.face_enrolled,
      consentAt: u.consent_at,
    })),
    devices: devices.map((d) => ({
      id: d.id,
      name: d.name,
      deviceType: d.device_type,
      location: d.location,
      endpointOrPort: d.endpoint_or_port,
      isActive: d.is_active,
      lastHeartbeatAt: d.last_heartbeat_at,
    })),
    settings,
  };
}
