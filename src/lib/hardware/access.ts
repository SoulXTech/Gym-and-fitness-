import { queryOne } from "@/db/pool";
import { demoRecordAttendance, isDemoStoreActive } from "@/db/demo-store";
import type { UserRole } from "@/lib/auth/session";

export type AttendanceMethod = "nfc" | "face" | "password" | "desk";
export type AttendanceDirection = "in" | "out";

export interface AttendanceResult {
  allowed: boolean;
  direction: "in" | "out" | "denied";
  method: AttendanceMethod;
  userName: string;
  userRole: UserRole;
  recordedAt: string;
  message: string;
  warning?: string;
  alertCreated?: boolean;
}

interface MemberAccessRow {
  id: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  status: "active" | "frozen" | "expired" | null;
  expires_at: string | null;
  frozen_until: string | null;
}

function formatShortDate(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export async function recordAttendanceEvent(params: {
  userId: string;
  method: AttendanceMethod;
  requestedDirection?: "in" | "out" | "auto";
  deviceId?: string | null;
  overrideAccess?: boolean;
}): Promise<AttendanceResult> {
  if (isDemoStoreActive()) {
    return demoRecordAttendance(params);
  }
  const {
    userId,
    method,
    requestedDirection = "auto",
    deviceId = null,
    overrideAccess = false,
  } = params;

  const user = await queryOne<MemberAccessRow>(
    `SELECT u.id, u.full_name, u.role, u.is_active,
            mp.status, mp.expires_at::text, mp.frozen_until::text
     FROM users u
     LEFT JOIN member_profiles mp ON mp.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );

  if (!user || !user.is_active) {
    throw new Error("Account is inactive or not found.");
  }

  let direction: AttendanceDirection = "in";
  if (requestedDirection === "auto") {
    const last = await queryOne<{ direction: string }>(
      `SELECT direction FROM attendance_logs
       WHERE user_id = $1 AND direction IN ('in', 'out')
         AND recorded_at >= CURRENT_DATE
       ORDER BY recorded_at DESC LIMIT 1`,
      [userId]
    );
    direction = last?.direction === "in" ? "out" : "in";
  } else {
    direction = requestedDirection;
  }

  // Enforce gym access rules for member check-ins
  if (user.role === "member" && direction === "in" && !overrideAccess) {
    const settings = await queryOne<{ access_rule: string }>(
      "SELECT access_rule FROM gym_settings WHERE id = 1"
    );
    const rule = settings?.access_rule ?? "block_expired";

    const todayStr = new Date().toISOString().slice(0, 10);
    const isFrozen = user.status === "frozen";
    const isExpired =
      user.status === "expired" ||
      (user.expires_at !== null && user.expires_at < todayStr);

    if (isFrozen || isExpired) {
      const daysLate = user.expires_at
        ? Math.max(
            0,
            Math.floor(
              (Date.parse(todayStr) - Date.parse(user.expires_at)) / 86_400_000
            )
          )
        : 0;
      const dateText = user.expires_at ? formatShortDate(user.expires_at) : "recently";
      const reason = isFrozen
        ? `Membership frozen${user.frozen_until ? ` until ${formatShortDate(user.frozen_until)}` : ""}`
        : `Plan expired ${dateText}`;

      if (rule === "block_expired" || (rule === "grace_3d" && (isFrozen || daysLate > 3))) {
        const log = await queryOne<{ recorded_at: string }>(
          `INSERT INTO attendance_logs (user_id, actor_role, direction, method, device_id, denial_reason)
           VALUES ($1, $2, 'denied', $3, $4, $5)
           RETURNING recorded_at::text`,
          [user.id, user.role, method, deviceId, reason]
        );

        const alertMsg = isFrozen
          ? `${user.full_name} tapped in while membership is frozen. Unfreeze at desk before entry.`
          : `${user.full_name} tapped in with a plan that expired ${dateText}. Renew before entry.`;

        await queryOne(
          `INSERT INTO access_alerts (user_id, alert_type, message)
           VALUES ($1, $2, $3) RETURNING id`,
          [user.id, isFrozen ? "frozen_plan" : "expired_plan", alertMsg]
        );

        return {
          allowed: false,
          direction: "denied",
          method,
          userName: user.full_name,
          userRole: user.role,
          recordedAt: log?.recorded_at ?? new Date().toISOString(),
          message: alertMsg,
          alertCreated: true,
        };
      }

      // warn_only or within 3-day grace
      const log = await queryOne<{ recorded_at: string }>(
        `INSERT INTO attendance_logs (user_id, actor_role, direction, method, device_id)
         VALUES ($1, $2, 'in', $3, $4)
         RETURNING recorded_at::text`,
        [user.id, user.role, method, deviceId]
      );

      const warnMsg = `${user.full_name} checked in on grace/warn rule (${reason}).`;
      await queryOne(
        `INSERT INTO access_alerts (user_id, alert_type, message)
         VALUES ($1, 'expired_plan', $2) RETURNING id`,
        [user.id, warnMsg]
      );

      return {
        allowed: true,
        direction: "in",
        method,
        userName: user.full_name,
        userRole: user.role,
        recordedAt: log?.recorded_at ?? new Date().toISOString(),
        message: `${user.full_name} checked in (${method.toUpperCase()}).`,
        warning: warnMsg,
        alertCreated: true,
      };
    }
  }

  const log = await queryOne<{ recorded_at: string }>(
    `INSERT INTO attendance_logs (user_id, actor_role, direction, method, device_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING recorded_at::text`,
    [user.id, user.role, direction, method, deviceId]
  );

  return {
    allowed: true,
    direction,
    method,
    userName: user.full_name,
    userRole: user.role,
    recordedAt: log?.recorded_at ?? new Date().toISOString(),
    message:
      direction === "in"
        ? `${user.full_name} clocked in (${method.toUpperCase()}).`
        : `${user.full_name} clocked out (${method.toUpperCase()}).`,
  };
}
