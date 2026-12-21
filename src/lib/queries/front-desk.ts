import { query, queryOne } from "@/db/pool";
import { demoGetFrontDeskOverview, isDemoStoreActive } from "@/db/demo-store";

export interface FrontDeskOverviewData {
  stats: {
    insideNow: number;
    expiredAlertsCount: number;
    trialPassesActive: number;
  };
  alerts: Array<{
    id: string;
    userId: string;
    userName: string;
    alertType: string;
    message: string;
    createdAt: string;
  }>;
  liveFeed: Array<{
    id: string;
    userId: string;
    userName: string;
    actorRole: string;
    direction: "in" | "out" | "denied";
    method: string;
    denialReason: string | null;
    recordedAt: string;
  }>;
  members: Array<{
    userId: string;
    fullName: string;
    email: string | null;
    phone: string;
    age: number | null;
    goal: string;
    status: "active" | "frozen" | "expired";
    expiresAt: string;
    frozenUntil: string | null;
    planId: number | null;
    planName: string | null;
    trainerId: string | null;
    trainerName: string | null;
    nfcUid: string | null;
    faceEnrolled: boolean;
    insideNow: boolean;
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
  inquiries: Array<{
    id: string;
    name: string;
    phone: string;
    email: string | null;
    interest: string;
    source: string;
    status: string;
    trialPassCode: string | null;
    trialDay: number;
    trialExpiresAt: string | null;
    notes: string | null;
    createdAt: string;
  }>;
  plans: Array<{
    id: number;
    name: string;
    priceInr: number;
    durationDays: number;
    ptSessionsIncluded: number;
    freezeDaysAllowed: number;
  }>;
  trainers: Array<{
    id: string;
    fullName: string;
  }>;
}

export async function getFrontDeskOverview(): Promise<FrontDeskOverviewData> {
  if (isDemoStoreActive()) {
    return demoGetFrontDeskOverview();
  }
  const insideRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM (
       SELECT DISTINCT ON (user_id) user_id, direction
       FROM attendance_logs
       WHERE actor_role = 'member'
         AND recorded_at >= CURRENT_DATE
         AND direction IN ('in', 'out')
       ORDER BY user_id, recorded_at DESC
     ) latest
     WHERE latest.direction = 'in'`
  );

  const alerts = await query<{
    id: string;
    user_id: string;
    full_name: string;
    alert_type: string;
    message: string;
    created_at: string;
  }>(
    `SELECT aa.id, aa.user_id, u.full_name, aa.alert_type, aa.message, aa.created_at::text
     FROM access_alerts aa
     JOIN users u ON u.id = aa.user_id
     WHERE aa.is_resolved = false
     ORDER BY aa.created_at DESC
     LIMIT 10`
  );

  const trialCountRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM inquiries WHERE status = 'trial_active'`
  );

  const liveFeed = await query<{
    id: string;
    user_id: string;
    full_name: string;
    actor_role: string;
    direction: "in" | "out" | "denied";
    method: string;
    denial_reason: string | null;
    recorded_at: string;
  }>(
    `SELECT al.id, al.user_id, u.full_name, al.actor_role, al.direction, al.method,
            al.denial_reason, al.recorded_at::text
     FROM attendance_logs al
     JOIN users u ON u.id = al.user_id
     ORDER BY al.recorded_at DESC
     LIMIT 25`
  );

  const members = await query<{
    user_id: string;
    full_name: string;
    email: string | null;
    phone: string;
    age: number | null;
    goal: string;
    status: "active" | "frozen" | "expired";
    expires_at: string;
    frozen_until: string | null;
    plan_id: number | null;
    plan_name: string | null;
    assigned_trainer_id: string | null;
    trainer_name: string | null;
    nfc_uid: string | null;
    face_enrolled: boolean;
    inside_now: boolean;
  }>(
    `SELECT u.id AS user_id, u.full_name, u.email, u.phone, mp.age, mp.goal,
            mp.status, mp.expires_at::text, mp.frozen_until::text,
            mp.plan_id, p.name AS plan_name, mp.assigned_trainer_id, t.full_name AS trainer_name,
            (SELECT card_uid FROM nfc_credentials nc WHERE nc.user_id = u.id AND nc.is_active = true LIMIT 1) AS nfc_uid,
            EXISTS(SELECT 1 FROM biometric_profiles bp WHERE bp.user_id = u.id AND bp.consent_given = true) AS face_enrolled,
            COALESCE((SELECT al.direction = 'in' FROM attendance_logs al WHERE al.user_id = u.id AND al.direction IN ('in', 'out') AND al.recorded_at >= CURRENT_DATE ORDER BY al.recorded_at DESC LIMIT 1), false) AS inside_now
     FROM users u
     JOIN member_profiles mp ON mp.user_id = u.id
     LEFT JOIN plans p ON p.id = mp.plan_id
     LEFT JOIN users t ON t.id = mp.assigned_trainer_id
     WHERE u.role = 'member' AND u.is_active = true
     ORDER BY u.full_name ASC`
  );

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
     LIMIT 30`
  );

  const inquiries = await query<{
    id: string;
    name: string;
    phone: string;
    email: string | null;
    interest: string;
    source: string;
    status: string;
    trial_pass_code: string | null;
    trial_day: number;
    trial_expires_at: string | null;
    notes: string | null;
    created_at: string;
  }>(
    `SELECT id, name, phone, email, interest, source, status, trial_pass_code,
            trial_day, trial_expires_at::text, notes, created_at::text
     FROM inquiries
     ORDER BY created_at DESC
     LIMIT 30`
  );

  const plans = await query<{
    id: number;
    name: string;
    price_inr: number;
    duration_days: number;
    pt_sessions_included: number;
    freeze_days_allowed: number;
  }>(
    `SELECT id, name, price_inr, duration_days, pt_sessions_included, freeze_days_allowed
     FROM plans WHERE is_active = true ORDER BY sort_order ASC`
  );

  const trainers = await query<{ id: string; full_name: string }>(
    `SELECT id, full_name FROM users WHERE role = 'trainer' AND is_active = true ORDER BY full_name ASC`
  );

  return {
    stats: {
      insideNow: insideRow?.cnt ?? 0,
      expiredAlertsCount: alerts.length,
      trialPassesActive: trialCountRow?.cnt ?? 0,
    },
    alerts: alerts.map((a) => ({
      id: a.id,
      userId: a.user_id,
      userName: a.full_name,
      alertType: a.alert_type,
      message: a.message,
      createdAt: a.created_at,
    })),
    liveFeed: liveFeed.map((l) => ({
      id: l.id,
      userId: l.user_id,
      userName: l.full_name,
      actorRole: l.actor_role,
      direction: l.direction,
      method: l.method,
      denialReason: l.denial_reason,
      recordedAt: l.recorded_at,
    })),
    members: members.map((m) => ({
      userId: m.user_id,
      fullName: m.full_name,
      email: m.email,
      phone: m.phone,
      age: m.age,
      goal: m.goal,
      status: m.status,
      expiresAt: m.expires_at,
      frozenUntil: m.frozen_until,
      planId: m.plan_id,
      planName: m.plan_name,
      trainerId: m.assigned_trainer_id,
      trainerName: m.trainer_name,
      nfcUid: m.nfc_uid,
      faceEnrolled: m.face_enrolled,
      insideNow: m.inside_now,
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
    inquiries: inquiries.map((i) => ({
      id: i.id,
      name: i.name,
      phone: i.phone,
      email: i.email,
      interest: i.interest,
      source: i.source,
      status: i.status,
      trialPassCode: i.trial_pass_code,
      trialDay: i.trial_day,
      trialExpiresAt: i.trial_expires_at,
      notes: i.notes,
      createdAt: i.created_at,
    })),
    plans: plans.map((pl) => ({
      id: pl.id,
      name: pl.name,
      priceInr: pl.price_inr,
      durationDays: pl.duration_days,
      ptSessionsIncluded: pl.pt_sessions_included,
      freezeDaysAllowed: pl.freeze_days_allowed,
    })),
    trainers: trainers.map((t) => ({ id: t.id, fullName: t.full_name })),
  };
}
