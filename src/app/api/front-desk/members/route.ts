import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { demoRegisterMember, isDemoStoreActive } from "@/db/demo-store";
import { withTransaction } from "@/db/pool";
import { hashPassword, normalizePhone } from "@/lib/auth/password";
import { requireApiAuth } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(["admin", "front_desk"], "can_register_members");
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      fullName?: string;
      phone?: string;
      email?: string;
      password?: string;
      age?: number;
      goal?: string;
      planId?: number;
      trainerId?: string;
      paymentMethod?: "UPI" | "Cash" | "Card";
      paymentStatus?: "paid" | "due";
      nfcUid?: string;
      inquiryId?: string;
    };

    const fullName = (body.fullName || "").trim();
    const phone = normalizePhone(body.phone || "");
    const email = (body.email || "").trim() || null;
    const password = body.password || "irondesk123";

    if (fullName.length < 2 || phone.length < 8) {
      return NextResponse.json(
        { error: "Full name and valid phone number are required." },
        { status: 400 }
      );
    }

    if (isDemoStoreActive()) {
      const createdUserId = demoRegisterMember({
        fullName,
        phone,
        email,
        password,
        age: body.age,
        goal: body.goal,
        planId: body.planId,
        trainerId: body.trainerId,
        paymentMethod: body.paymentMethod,
        paymentStatus: body.paymentStatus,
        nfcUid: body.nfcUid,
        inquiryId: body.inquiryId,
      });
      return NextResponse.json({ ok: true, userId: createdUserId }, { status: 201 });
    }

    const createdUserId = await withTransaction(async (client) => {
      const planRes = await client.query<{
        id: number;
        name: string;
        price_inr: number;
        duration_days: number;
        pt_sessions_included: number;
      }>(
        body.planId
          ? `SELECT id, name, price_inr, duration_days, pt_sessions_included FROM plans WHERE id = $1`
          : `SELECT id, name, price_inr, duration_days, pt_sessions_included FROM plans WHERE is_active = true ORDER BY sort_order ASC LIMIT 1`,
        body.planId ? [body.planId] : []
      );
      const plan = planRes.rows[0];
      if (!plan) throw new Error("No active plan found.");

      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
         VALUES ($1, $2, $3, $4, 'member', true) RETURNING id`,
        [fullName, email, phone, hashPassword(password)]
      );
      const userId = userRes.rows[0].id;

      const startsAt = new Date().toISOString().slice(0, 10);
      const exp = new Date();
      exp.setDate(exp.getDate() + plan.duration_days);
      const expiresAt = exp.toISOString().slice(0, 10);

      await client.query(
        `INSERT INTO member_profiles (
           user_id, age, goal, assigned_trainer_id, plan_id, status,
           starts_at, expires_at, pt_sessions_total, pt_sessions_used
         ) VALUES ($1, $2, $3, $4, $5, 'active', $6, $7, $8, 0)`,
        [
          userId,
          body.age ? Number(body.age) : null,
          (body.goal || "Strength").trim(),
          body.trainerId || null,
          plan.id,
          startsAt,
          expiresAt,
          plan.pt_sessions_included,
        ]
      );

      const receiptNum = `RCP-${new Date().getFullYear()}-${randomInt(1000, 9999)}`;
      const payStatus = body.paymentStatus === "due" ? "due" : "paid";
      await client.query(
        `INSERT INTO payments (receipt_number, member_id, plan_id, amount_inr, method, status, paid_at, due_date, notes, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          receiptNum,
          userId,
          plan.id,
          plan.price_inr,
          body.paymentMethod || "UPI",
          payStatus,
          payStatus === "paid" ? new Date().toISOString() : null,
          payStatus === "due" ? startsAt : null,
          `${plan.name} registration`,
          auth.user.id,
        ]
      );

      if (body.nfcUid && body.nfcUid.trim()) {
        await client.query(
          `INSERT INTO nfc_credentials (user_id, card_uid, label, reader_type, enrolled_by)
           VALUES ($1, $2, $3, 'usb_hid', $4)`,
          [userId, body.nfcUid.trim().toUpperCase(), `${fullName} Keycard`, auth.user.id]
        );
      }

      if (body.inquiryId) {
        await client.query(
          `UPDATE inquiries SET status = 'converted' WHERE id = $1`,
          [body.inquiryId]
        );
      }

      return userId;
    });

    return NextResponse.json({ ok: true, userId: createdUserId }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not register member" },
      { status: 400 }
    );
  }
}
