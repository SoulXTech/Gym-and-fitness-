import { NextRequest, NextResponse } from "next/server";
import { demoFindUserByIdentifier, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { normalizePhone, verifyPassword } from "@/lib/auth/password";
import {
  attachSessionCookie,
  roleHomePath,
  UserRole,
} from "@/lib/auth/session";
import { recordAttendanceEvent } from "@/lib/hardware/access";

interface LoginUserRow {
  id: string;
  full_name: string;
  email: string | null;
  phone: string;
  password_hash: string;
  role: UserRole;
  is_active: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      identifier?: string;
      password?: string;
      clockDirection?: "in" | "out";
    };

    const rawIdentifier = (body.identifier || "").trim();
    const password = body.password || "";

    if (!rawIdentifier || !password) {
      return NextResponse.json(
        { error: "Please enter your email or phone and password." },
        { status: 400 }
      );
    }

    const user: LoginUserRow | null = isDemoStoreActive()
      ? (() => {
          const demo = demoFindUserByIdentifier(rawIdentifier);
          return demo
            ? {
                id: demo.id,
                full_name: demo.fullName,
                email: demo.email,
                phone: demo.phone,
                password_hash: demo.passwordHash,
                role: demo.role,
                is_active: demo.isActive,
              }
            : null;
        })()
      : rawIdentifier.includes("@")
        ? await queryOne<LoginUserRow>(
            `SELECT id, full_name, email, phone, password_hash, role, is_active
             FROM users WHERE LOWER(email) = LOWER($1)`,
            [rawIdentifier]
          )
        : await queryOne<LoginUserRow>(
            `SELECT id, full_name, email, phone, password_hash, role, is_active
             FROM users WHERE phone = $1`,
            [normalizePhone(rawIdentifier)]
          );

    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json(
        { error: "Invalid email/phone or password." },
        { status: 401 }
      );
    }

    if (!user.is_active) {
      return NextResponse.json(
        { error: "This account is deactivated. Contact the gym admin." },
        { status: 403 }
      );
    }

    // If user clicked "Clock in" or "Clock out" with credentials
    if (body.clockDirection === "in" || body.clockDirection === "out") {
      const clockResult = await recordAttendanceEvent({
        userId: user.id,
        method: "password",
        requestedDirection: body.clockDirection,
      });

      const res = NextResponse.json(
        {
          ok: clockResult.allowed,
          attendance: clockResult,
          user: {
            id: user.id,
            fullName: user.full_name,
            role: user.role,
          },
          redirectTo: roleHomePath(user.role),
        },
        { status: clockResult.allowed ? 200 : 403 }
      );
      return attachSessionCookie(res, user.id, user.role);
    }

    const res = NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      redirectTo: roleHomePath(user.role),
    });
    return attachSessionCookie(res, user.id, user.role);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login failed" },
      { status: 500 }
    );
  }
}
