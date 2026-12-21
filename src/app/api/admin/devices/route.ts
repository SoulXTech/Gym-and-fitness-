import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { demoCreateDevice, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(["admin"]);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      name?: string;
      deviceType?: "web_nfc" | "usb_hid" | "network_reader" | "face_kiosk";
      location?: string;
      endpointOrPort?: string;
    };

    const name = (body.name || "").trim();
    const location = (body.location || "").trim();
    const deviceType = body.deviceType || "network_reader";

    if (!name || !location) {
      return NextResponse.json(
        { error: "Device name and location are required." },
        { status: 400 }
      );
    }

    if (isDemoStoreActive()) {
      const created = demoCreateDevice({
        name,
        deviceType,
        location,
        endpointOrPort: (body.endpointOrPort || "").trim() || null,
      });
      return NextResponse.json(
        { ok: true, id: created.id, generatedApiKey: created.generatedApiKey },
        { status: 201 }
      );
    }

    const rawKey =
      deviceType === "network_reader"
        ? `idk_${randomBytes(12).toString("hex")}`
        : null;
    const keyHash = rawKey
      ? createHash("sha256").update(rawKey).digest("hex")
      : null;

    const row = await queryOne<{ id: string }>(
      `INSERT INTO hardware_devices (name, device_type, location, endpoint_or_port, api_key_hash, is_active, last_heartbeat_at)
       VALUES ($1, $2, $3, $4, $5, true, NOW()) RETURNING id`,
      [name, deviceType, location, (body.endpointOrPort || "").trim() || null, keyHash]
    );

    return NextResponse.json(
      { ok: true, id: row?.id, generatedApiKey: rawKey },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not add device" },
      { status: 400 }
    );
  }
}
