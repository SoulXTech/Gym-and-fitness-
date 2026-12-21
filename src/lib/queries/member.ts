import { query, queryOne } from "@/db/pool";
import { demoGetMemberOverview, isDemoStoreActive } from "@/db/demo-store";

export interface MemberOverviewData {
  profile: {
    userId: string;
    fullName: string;
    firstName: string;
    email: string | null;
    phone: string;
    planName: string;
    planPriceInr: number;
    status: "active" | "frozen" | "expired";
    expiresAt: string;
    frozenUntil: string | null;
    ptSessionsLeft: number;
    ptSessionsTotal: number;
    trainerName: string | null;
    visitsThisMonth: number;
  };
  receipts: Array<{
    id: string;
    receiptNumber: string;
    amountInr: number;
    method: string;
    status: string;
    paidAt: string | null;
    planName: string | null;
    notes: string | null;
  }>;
  attendance: Array<{
    id: string;
    direction: string;
    method: string;
    recordedAt: string;
    denialReason: string | null;
  }>;
  nfcCards: Array<{
    id: string;
    cardUid: string;
    label: string;
  }>;
  biometrics: {
    enrolled: boolean;
    consentGiven: boolean;
    consentAt: string | null;
  };
}

export async function getMemberOverview(
  userId: string
): Promise<MemberOverviewData | null> {
  if (isDemoStoreActive()) {
    return demoGetMemberOverview(userId);
  }
  const row = await queryOne<{
    user_id: string;
    full_name: string;
    email: string | null;
    phone: string;
    plan_name: string | null;
    price_inr: number | null;
    status: "active" | "frozen" | "expired";
    expires_at: string;
    frozen_until: string | null;
    pt_sessions_total: number;
    pt_sessions_used: number;
    trainer_name: string | null;
  }>(
    `SELECT u.id AS user_id, u.full_name, u.email, u.phone,
            p.name AS plan_name, p.price_inr,
            mp.status, mp.expires_at::text, mp.frozen_until::text,
            mp.pt_sessions_total, mp.pt_sessions_used,
            t.full_name AS trainer_name
     FROM users u
     JOIN member_profiles mp ON mp.user_id = u.id
     LEFT JOIN plans p ON p.id = mp.plan_id
     LEFT JOIN users t ON t.id = mp.assigned_trainer_id
     WHERE u.id = $1`,
    [userId]
  );

  if (!row) return null;

  const visitsRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM attendance_logs
     WHERE user_id = $1 AND direction = 'in'
       AND recorded_at >= date_trunc('month', CURRENT_DATE)`,
    [userId]
  );

  const receipts = await query<{
    id: string;
    receipt_number: string;
    amount_inr: number;
    method: string;
    status: string;
    paid_at: string | null;
    plan_name: string | null;
    notes: string | null;
  }>(
    `SELECT pay.id, pay.receipt_number, pay.amount_inr, pay.method, pay.status,
            pay.paid_at::text, pl.name AS plan_name, pay.notes
     FROM payments pay
     LEFT JOIN plans pl ON pl.id = pay.plan_id
     WHERE pay.member_id = $1
     ORDER BY COALESCE(pay.paid_at, pay.created_at) DESC
     LIMIT 20`,
    [userId]
  );

  const attendance = await query<{
    id: string;
    direction: string;
    method: string;
    recorded_at: string;
    denial_reason: string | null;
  }>(
    `SELECT id, direction, method, recorded_at::text, denial_reason
     FROM attendance_logs
     WHERE user_id = $1
     ORDER BY recorded_at DESC
     LIMIT 30`,
    [userId]
  );

  const nfcCards = await query<{ id: string; card_uid: string; label: string }>(
    `SELECT id, card_uid, label FROM nfc_credentials
     WHERE user_id = $1 AND is_active = true`,
    [userId]
  );

  const bio = await queryOne<{
    consent_given: boolean;
    consent_at: string | null;
  }>(
    `SELECT consent_given, consent_at::text FROM biometric_profiles WHERE user_id = $1`,
    [userId]
  );

  const firstName = row.full_name.trim().split(/\s+/)[0] || row.full_name;
  return {
    profile: {
      userId: row.user_id,
      fullName: row.full_name,
      firstName,
      email: row.email,
      phone: row.phone,
      planName: row.plan_name || "No plan",
      planPriceInr: row.price_inr ?? 0,
      status: row.status,
      expiresAt: row.expires_at,
      frozenUntil: row.frozen_until,
      ptSessionsLeft: Math.max(0, row.pt_sessions_total - row.pt_sessions_used),
      ptSessionsTotal: row.pt_sessions_total,
      trainerName: row.trainer_name,
      visitsThisMonth: visitsRow?.cnt ?? 0,
    },
    receipts: receipts.map((r) => ({
      id: r.id,
      receiptNumber: r.receipt_number,
      amountInr: r.amount_inr,
      method: r.method,
      status: r.status,
      paidAt: r.paid_at,
      planName: r.plan_name,
      notes: r.notes,
    })),
    attendance: attendance.map((a) => ({
      id: a.id,
      direction: a.direction,
      method: a.method,
      recordedAt: a.recorded_at,
      denialReason: a.denial_reason,
    })),
    nfcCards: nfcCards.map((c) => ({
      id: c.id,
      cardUid: c.card_uid,
      label: c.label,
    })),
    biometrics: {
      enrolled: Boolean(bio),
      consentGiven: Boolean(bio?.consent_given),
      consentAt: bio?.consent_at ?? null,
    },
  };
}
