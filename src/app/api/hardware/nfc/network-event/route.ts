import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  demoFindNetworkReaderDevice,
  demoFindNfcUser,
  demoGetRecentAttendanceEvents,
  demoTouchDeviceHeartbeat,
  isDemoStoreActive,
} from "@/db/demo-store";
import { query, queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";
import { recordAttendanceEvent } from "@/lib/hardware/access";

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export async function POST(req: NextRequest) {
  try {
    const readerKey = req.headers.get("x-reader-key") || "";
    if (!readerKey) {
      return NextResponse.json(
        { error: "Missing x-reader-key header for network NFC reader." },
        { status: 401 }
      );
    }

    const device = isDemoStoreActive()
      ? (() => {
          const d = demoFindNetworkReaderDevice(readerKey);
          return d ? { id: d.id, name: d.name, is_active: d.isActive } : null;
        })()
      : await queryOne<{ id: string; name: string; is_active: boolean }>(
          `SELECT id, name, is_active FROM hardware_devices
           WHERE device_type = 'network_reader' AND api_key_hash = $1`,
          [sha256Hex(readerKey)]
        );

    if (!device || !device.is_active) {
      return NextResponse.json(
        { error: "Invalid or inactive network reader API key." },
        { status: 403 }
      );
    }

    if (isDemoStoreActive()) {
      demoTouchDeviceHeartbeat(device.id);
    } else {
      await queryOne(
        `UPDATE hardware_devices SET last_heartbeat_at = NOW() WHERE id = $1 RETURNING id`,
        [device.id]
      );
    }

    const body = (await req.json()) as {
      cardUid?: string;
      direction?: "in" | "out" | "auto";
    };
    const cardUid = (body.cardUid || "").trim().toUpperCase();
    if (!cardUid) {
      return NextResponse.json({ error: "cardUid is required" }, { status: 400 });
    }

    const cred = isDemoStoreActive()
      ? (() => {
          const m = demoFindNfcUser(cardUid);
          return m && m.cred_active ? { user_id: m.user_id } : null;
        })()
      : await queryOne<{ user_id: string }>(
          `SELECT user_id FROM nfc_credentials WHERE UPPER(card_uid) = $1 AND is_active = true`,
          [cardUid]
        );
    if (!cred) {
      return NextResponse.json(
        { error: `Unregistered NFC card ${cardUid}` },
        { status: 404 }
      );
    }

    const result = await recordAttendanceEvent({
      userId: cred.user_id,
      method: "nfc",
      requestedDirection: body.direction || "auto",
      deviceId: device.id,
    });

    return NextResponse.json(
      { ok: result.allowed, device: device.name, attendance: result },
      { status: result.allowed ? 200 : 403 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Network reader event error" },
      { status: 500 }
    );
  }
}

export async function GET() {
  const auth = await requireApiAuth(["admin", "front_desk"]);
  if (auth.error) return auth.error;

  if (isDemoStoreActive()) {
    return NextResponse.json({ events: demoGetRecentAttendanceEvents(12) });
  }

  const events = await query(
    `SELECT al.id, u.full_name, al.actor_role, al.direction, al.method,
            al.denial_reason, al.recorded_at::text, hd.name AS device_name
     FROM attendance_logs al
     JOIN users u ON u.id = al.user_id
     LEFT JOIN hardware_devices hd ON hd.id = al.device_id
     ORDER BY al.recorded_at DESC
     LIMIT 12`
  );
  return NextResponse.json({ events });
}
