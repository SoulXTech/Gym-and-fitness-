import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(["admin", "front_desk"], "can_enroll_hardware");
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      userId?: string;
      cardUid?: string;
      label?: string;
      readerType?: "web_nfc" | "usb_hid" | "network_reader" | "simulator";
    };

    const userId = (body.userId || "").trim();
    const cardUid = (body.cardUid || "").trim().toUpperCase();
    const label = (body.label || "Primary card").trim();
    const readerType = body.readerType || "simulator";

    if (!userId || !cardUid) {
      return NextResponse.json(
        { error: "User and NFC card UID are required." },
        { status: 400 }
      );
    }

    const conflict = await queryOne<{ user_id: string }>(
      `SELECT user_id FROM nfc_credentials WHERE UPPER(card_uid) = $1 AND user_id <> $2`,
      [cardUid, userId]
    );
    if (conflict) {
      return NextResponse.json(
        { error: `Card ${cardUid} is already assigned to another account.` },
        { status: 409 }
      );
    }

    const existing = await queryOne<{ id: string }>(
      `SELECT id FROM nfc_credentials WHERE UPPER(card_uid) = $1 AND user_id = $2`,
      [cardUid, userId]
    );

    if (existing) {
      await queryOne(
        `UPDATE nfc_credentials SET is_active = true, label = $2, reader_type = $3 WHERE id = $1 RETURNING id`,
        [existing.id, label, readerType]
      );
    } else {
      await queryOne(
        `INSERT INTO nfc_credentials (user_id, card_uid, label, reader_type, enrolled_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [userId, cardUid, label, readerType, auth.user.id]
      );
    }

    await queryOne(
      `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
       VALUES ($1, 'NFC_ENROLLED', 'user', $2, $3::jsonb) RETURNING id`,
      [auth.user.id, userId, JSON.stringify({ cardUid, readerType })]
    );

    return NextResponse.json({
      ok: true,
      message: `NFC card ${cardUid} assigned.`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not enroll NFC card" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireApiAuth(["admin", "front_desk"], "can_enroll_hardware");
  if (auth.error) return auth.error;

  const cardUid = (req.nextUrl.searchParams.get("cardUid") || "").trim().toUpperCase();
  if (!cardUid) {
    return NextResponse.json({ error: "cardUid is required" }, { status: 400 });
  }

  await queryOne(
    `DELETE FROM nfc_credentials WHERE UPPER(card_uid) = $1 RETURNING id`,
    [cardUid]
  );
  return NextResponse.json({ ok: true, message: `NFC card ${cardUid} removed.` });
}
