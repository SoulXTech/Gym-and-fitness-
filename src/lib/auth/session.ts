import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { hasDatabaseUrl, queryOne } from "@/db/pool";
import { demoFindUserById, isDemoStoreActive } from "@/db/demo-store";

export type UserRole = "admin" | "front_desk" | "trainer" | "member";

export type StaffPermissionKey =
  | "can_register_members"
  | "can_log_payments"
  | "can_freeze_renew"
  | "can_enroll_hardware"
  | "can_manage_trials"
  | "can_override_access"
  | "can_manage_plans"
  | "can_manage_staff";

export type StaffPermissions = Record<StaffPermissionKey, boolean>;

export interface SessionUser {
  id: string;
  fullName: string;
  email: string | null;
  phone: string;
  role: UserRole;
  permissions: StaffPermissions;
}

interface SessionPayload {
  uid: string;
  role: UserRole;
  exp: number;
}

export const SESSION_COOKIE_NAME = "irondesk_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

function getSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    "irondesk-dev-session-secret-change-in-production-2026"
  );
}

function sign(encodedPayload: string): string {
  return createHmac("sha256", getSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function createSessionToken(userId: string, role: UserRole): string {
  const payload: SessionPayload = {
    uid: userId,
    role,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = sign(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const actualSig = token.slice(dot + 1);
  const expectedSig = sign(encoded);

  const a = Buffer.from(actualSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!parsed.uid || !parsed.role || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function roleHomePath(role: UserRole): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "front_desk":
      return "/front-desk";
    case "trainer":
      return "/trainer";
    case "member":
      return "/member";
  }
}

export function attachSessionCookie(
  response: NextResponse,
  userId: string,
  role: UserRole
): NextResponse {
  const token = createSessionToken(userId, role);
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: process.env.NODE_ENV === "production",
  });
  return response;
}

export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

interface DbSessionRow {
  id: string;
  full_name: string;
  email: string | null;
  phone: string;
  role: UserRole;
  is_active: boolean;
  can_register_members: boolean | null;
  can_log_payments: boolean | null;
  can_freeze_renew: boolean | null;
  can_enroll_hardware: boolean | null;
  can_manage_trials: boolean | null;
  can_override_access: boolean | null;
  can_manage_plans: boolean | null;
  can_manage_staff: boolean | null;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  const payload = verifySessionToken(raw);
  if (!payload) return null;

  if (isDemoStoreActive()) {
    const demoUser = demoFindUserById(payload.uid);
    if (!demoUser || !demoUser.isActive) return null;
    return {
      id: demoUser.id,
      fullName: demoUser.fullName,
      email: demoUser.email,
      phone: demoUser.phone,
      role: demoUser.role,
      permissions: demoUser.permissions,
    };
  }

  if (!hasDatabaseUrl()) return null;

  try {
    const row = await queryOne<DbSessionRow>(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active,
              sp.can_register_members, sp.can_log_payments, sp.can_freeze_renew,
              sp.can_enroll_hardware, sp.can_manage_trials, sp.can_override_access,
              sp.can_manage_plans, sp.can_manage_staff
       FROM users u
       LEFT JOIN staff_permissions sp ON sp.user_id = u.id
       WHERE u.id = $1`,
      [payload.uid]
    );

    if (!row || !row.is_active) return null;

    const isAdmin = row.role === "admin";
    return {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      role: row.role,
      permissions: {
        can_register_members: isAdmin || Boolean(row.can_register_members),
        can_log_payments: isAdmin || Boolean(row.can_log_payments),
        can_freeze_renew: isAdmin || Boolean(row.can_freeze_renew),
        can_enroll_hardware: isAdmin || Boolean(row.can_enroll_hardware),
        can_manage_trials: isAdmin || Boolean(row.can_manage_trials),
        can_override_access: isAdmin || Boolean(row.can_override_access),
        can_manage_plans: isAdmin || Boolean(row.can_manage_plans),
        can_manage_staff: isAdmin || Boolean(row.can_manage_staff),
      },
    };
  } catch {
    return null;
  }
}

export async function requireApiAuth(
  allowedRoles?: UserRole[],
  requiredPermission?: StaffPermissionKey
): Promise<
  { user: SessionUser; error?: undefined } | { user?: undefined; error: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      error: NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      ),
    };
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      error: NextResponse.json(
        { error: "Insufficient role permissions" },
        { status: 403 }
      ),
    };
  }
  if (requiredPermission && !user.permissions[requiredPermission]) {
    return {
      error: NextResponse.json(
        { error: `Missing permission: ${requiredPermission}` },
        { status: 403 }
      ),
    };
  }
  return { user };
}
