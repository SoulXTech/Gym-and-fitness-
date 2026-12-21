import { query, queryOne } from "@/db/pool";
import { demoGetTrainerOverview, isDemoStoreActive } from "@/db/demo-store";

export interface TrainerOverviewData {
  trainer: {
    id: string;
    fullName: string;
    specialty: string | null;
    shiftLabel: string | null;
    onShift: boolean;
    clockedInAt: string | null;
  };
  stats: {
    assignedMembersCount: number;
    sessionsTodayCount: number;
  };
  assignedMembers: Array<{
    userId: string;
    fullName: string;
    phone: string;
    age: number | null;
    goal: string;
    status: string;
    expiresAt: string;
    visitsThisMonth: number;
    lastVisitAt: string | null;
    ptSessionsLeft: number;
    ptSessionsTotal: number;
  }>;
  sessions: Array<{
    id: string;
    memberId: string;
    memberName: string;
    scheduledFor: string;
    title: string;
    status: "upcoming" | "done" | "missed" | "cancelled";
    workoutNotes: string | null;
  }>;
  clockLogs: Array<{
    id: string;
    direction: string;
    method: string;
    recordedAt: string;
  }>;
}

export async function getTrainerOverview(
  trainerId: string
): Promise<TrainerOverviewData> {
  if (isDemoStoreActive()) {
    return demoGetTrainerOverview(trainerId);
  }
  const trainerRow = await queryOne<{
    id: string;
    full_name: string;
    specialty: string | null;
    shift_label: string | null;
  }>(
    `SELECT u.id, u.full_name, sp.specialty, sp.shift_label
     FROM users u
     LEFT JOIN staff_permissions sp ON sp.user_id = u.id
     WHERE u.id = $1`,
    [trainerId]
  );

  const lastShift = await queryOne<{ direction: string; recorded_at: string }>(
    `SELECT direction, recorded_at::text
     FROM attendance_logs
     WHERE user_id = $1 AND direction IN ('in', 'out')
     ORDER BY recorded_at DESC LIMIT 1`,
    [trainerId]
  );

  const members = await query<{
    user_id: string;
    full_name: string;
    phone: string;
    age: number | null;
    goal: string;
    status: string;
    expires_at: string;
    pt_sessions_total: number;
    pt_sessions_used: number;
    visits_this_month: number;
    last_visit_at: string | null;
  }>(
    `SELECT u.id AS user_id, u.full_name, u.phone, mp.age, mp.goal, mp.status,
            mp.expires_at::text, mp.pt_sessions_total, mp.pt_sessions_used,
            COALESCE(v.cnt, 0)::int AS visits_this_month,
            v.last_visit::text AS last_visit_at
     FROM member_profiles mp
     JOIN users u ON u.id = mp.user_id
     LEFT JOIN LATERAL (
       SELECT COUNT(*) FILTER (WHERE recorded_at >= date_trunc('month', CURRENT_DATE)) AS cnt,
              MAX(recorded_at) AS last_visit
       FROM attendance_logs al
       WHERE al.user_id = u.id AND al.direction = 'in'
     ) v ON true
     WHERE mp.assigned_trainer_id = $1
     ORDER BY u.full_name ASC`,
    [trainerId]
  );

  const sessions = await query<{
    id: string;
    member_id: string;
    member_name: string;
    scheduled_for: string;
    title: string;
    status: "upcoming" | "done" | "missed" | "cancelled";
    workout_notes: string | null;
  }>(
    `SELECT ts.id, ts.member_id, u.full_name AS member_name,
            ts.scheduled_for::text, ts.title, ts.status, ts.workout_notes
     FROM training_sessions ts
     JOIN users u ON u.id = ts.member_id
     WHERE ts.trainer_id = $1
     ORDER BY ts.scheduled_for ASC
     LIMIT 30`,
    [trainerId]
  );

  const todayStr = new Date().toISOString().slice(0, 10);
  const sessionsTodayCount = sessions.filter((s) =>
    s.scheduled_for.slice(0, 10) === todayStr
  ).length;

  const clockLogs = await query<{
    id: string;
    direction: string;
    method: string;
    recorded_at: string;
  }>(
    `SELECT id, direction, method, recorded_at::text
     FROM attendance_logs
     WHERE user_id = $1
     ORDER BY recorded_at DESC
     LIMIT 12`,
    [trainerId]
  );

  return {
    trainer: {
      id: trainerRow?.id || trainerId,
      fullName: trainerRow?.full_name || "Trainer",
      specialty: trainerRow?.specialty ?? null,
      shiftLabel: trainerRow?.shift_label ?? null,
      onShift: lastShift?.direction === "in",
      clockedInAt: lastShift?.direction === "in" ? lastShift.recorded_at : null,
    },
    stats: {
      assignedMembersCount: members.length,
      sessionsTodayCount,
    },
    assignedMembers: members.map((m) => ({
      userId: m.user_id,
      fullName: m.full_name,
      phone: m.phone,
      age: m.age,
      goal: m.goal,
      status: m.status,
      expiresAt: m.expires_at,
      visitsThisMonth: m.visits_this_month,
      lastVisitAt: m.last_visit_at,
      ptSessionsLeft: Math.max(0, m.pt_sessions_total - m.pt_sessions_used),
      ptSessionsTotal: m.pt_sessions_total,
    })),
    sessions: sessions.map((s) => ({
      id: s.id,
      memberId: s.member_id,
      memberName: s.member_name,
      scheduledFor: s.scheduled_for,
      title: s.title,
      status: s.status,
      workoutNotes: s.workout_notes,
    })),
    clockLogs: clockLogs.map((c) => ({
      id: c.id,
      direction: c.direction,
      method: c.method,
      recordedAt: c.recorded_at,
    })),
  };
}
