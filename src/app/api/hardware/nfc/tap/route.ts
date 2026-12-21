import { NextRequest, NextResponse } from "next/server";
import { demoFindNfcUser, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { attachSessionCookie, roleHomePath, UserRole } from "@/lib/auth/session";
import { recordAttendanceEvent } from "@/lib/hardware/access";

interface NfcUserRow {
  user_id: string;
  full_name: string;
  role: UserRole;
  user_active: boolean;
  cred_active: boolean;
  card_uid: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      cardUid?: string;
      source?: "web_nfc" | "usb_hid" | "network_reader" | "simulator";
      mode?: "login" | "clock" | "login_and_clock";
      direction?: "in" | "out" | "auto";
    };

    const cardUid = (body.cardUid || "").trim().toUpperCase();
    const mode = body.mode || "clock";

    if (!cardUid) {
      return NextResponse.json(
        { error: "NFC card UID is required." },
        { status: 400 }
      );
    }

    const match = isDemoStoreActive()
      ? demoFindNfcUser(cardUid)
      : await queryOne<NfcUserRow>(
          `SELECT nc.user_id, u.full_name, u.role, u.is_active AS user_active,
                  nc.is_active AS cred_active, nc.card_uid
           FROM nfc_credentials nc
           JOIN users u ON u.id = nc.user_id
           WHERE UPPER(nc.card_uid) = $1`,
          [cardUid]
        );

    if (!match || !match.user_active || !match.cred_active) {
      return NextResponse.json(
        { error: `Unknown or inactive NFC card (${cardUid}).` },
        { status: 404 }
      );
    }

    if (mode === "clock") {
      const attendance = await recordAttendanceEvent({
        userId: match.user_id,
        method: "nfc",
        requestedDirection: body.direction || "auto",
      });
      return NextResponse.json(
        {
          ok: attendance.allowed,
          attendance,
          user: {
            id: match.user_id,
            fullName: match.full_name,
            role: match.role,
          },
        },
        { status: attendance.allowed ? 200 : 403 }
      );
    }

    let attendance = null;
    if (mode === "login_and_clock") {
      attendance = await recordAttendanceEvent({
        userId: match.user_id,
        method: "nfc",
        requestedDirection: body.direction || "in",
      });
    }

    const res = NextResponse.json({
      ok: true,
      attendance,
      user: {
        id: match.user_id,
        fullName: match.full_name,
        role: match.role,
      },
      redirectTo: roleHomePath(match.role),
    });
    return attachSessionCookie(res, match.user_id, match.role);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "NFC tap failed" },
      { status: 500 }
    );
  }
}
