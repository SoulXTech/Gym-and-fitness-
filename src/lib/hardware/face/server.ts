import { randomBytes } from "node:crypto";
import { query, queryOne } from "@/db/pool";
import {
  demoCreateLivenessChallenge,
  demoDeleteFace,
  demoEnrollFace,
  demoMatchFace,
  demoVerifyLiveness,
  isDemoStoreActive,
} from "@/db/demo-store";
import type { UserRole } from "@/lib/auth/session";
import {
  cosineSimilarity,
  decryptFaceTemplate,
  encryptFaceTemplate,
  FACE_DESCRIPTOR_LENGTH,
} from "./crypto";

export type LivenessChallengeType = "turn_left" | "blink_twice" | "nod";

export interface LivenessProof {
  passed: boolean;
  score: number;
  method: "webcam" | "simulator";
  frameDelta?: number;
}

const CHALLENGE_PROMPTS: Record<LivenessChallengeType, string> = {
  turn_left: "Turn your head slightly left, then center",
  blink_twice: "Blink naturally twice while facing the camera",
  nod: "Give one gentle nod toward the camera",
};

export async function createLivenessChallenge() {
  if (isDemoStoreActive()) {
    return demoCreateLivenessChallenge();
  }
  const types: LivenessChallengeType[] = ["turn_left", "blink_twice", "nod"];
  const challengeType = types[Math.floor(Math.random() * types.length)];
  const nonce = randomBytes(12).toString("hex");

  const row = await queryOne<{
    id: string;
    challenge_type: LivenessChallengeType;
    nonce: string;
    expires_at: string;
  }>(
    `INSERT INTO face_liveness_challenges (challenge_type, nonce, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '90 seconds')
     RETURNING id, challenge_type, nonce, expires_at::text`,
    [challengeType, nonce]
  );

  if (!row) throw new Error("Failed to issue liveness challenge");
  return {
    id: row.id,
    challengeType: row.challenge_type,
    prompt: CHALLENGE_PROMPTS[row.challenge_type],
    nonce: row.nonce,
    expiresAt: row.expires_at,
  };
}

export async function verifyAndConsumeLiveness(
  challengeId: string | undefined,
  proof: LivenessProof | undefined
): Promise<{ ok: boolean; error?: string }> {
  if (isDemoStoreActive()) {
    return demoVerifyLiveness(challengeId, proof);
  }
  const settings = await queryOne<{ face_liveness_required: boolean }>(
    "SELECT face_liveness_required FROM gym_settings WHERE id = 1"
  );
  const required = settings?.face_liveness_required ?? true;
  if (!required) return { ok: true };

  if (!challengeId || !proof) {
    return { ok: false, error: "Liveness challenge verification is required." };
  }

  const challenge = await queryOne<{
    id: string;
    expires_at: string;
    used_at: string | null;
  }>(
    `SELECT id, expires_at::text, used_at::text
     FROM face_liveness_challenges WHERE id = $1`,
    [challengeId]
  );

  if (!challenge) {
    return { ok: false, error: "Liveness challenge not found." };
  }
  if (challenge.used_at) {
    return { ok: false, error: "Liveness challenge already used. Please retry." };
  }
  if (new Date(challenge.expires_at).getTime() < Date.now()) {
    return { ok: false, error: "Liveness challenge expired. Please retry." };
  }

  await queryOne(
    `UPDATE face_liveness_challenges SET used_at = NOW() WHERE id = $1 RETURNING id`,
    [challengeId]
  );

  if (!proof.passed || proof.score < 0.65) {
    return {
      ok: false,
      error: "Liveness check failed (static photo or insufficient motion). Use password fallback if needed.",
    };
  }
  if (proof.method === "webcam" && (proof.frameDelta ?? 0) < 0.008) {
    return {
      ok: false,
      error: "No natural facial motion detected during liveness check.",
    };
  }
  return { ok: true };
}

export async function enrollFaceTemplate(params: {
  userId: string;
  consentGiven: boolean;
  descriptor: number[];
  challengeId?: string;
  livenessProof?: LivenessProof;
  enrolledBy: string;
}) {
  if (isDemoStoreActive()) {
    return demoEnrollFace(params);
  }
  if (!params.consentGiven) {
    throw new Error("Explicit member consent is required before storing face data.");
  }
  if (!Array.isArray(params.descriptor) || params.descriptor.length !== FACE_DESCRIPTOR_LENGTH) {
    throw new Error("Invalid face descriptor dimensions.");
  }

  const liveness = await verifyAndConsumeLiveness(
    params.challengeId,
    params.livenessProof
  );
  if (!liveness.ok) {
    throw new Error(liveness.error || "Liveness check failed.");
  }

  const encrypted = encryptFaceTemplate(params.descriptor);

  await queryOne(
    `INSERT INTO biometric_profiles (user_id, consent_given, consent_at, encrypted_template, liveness_verified, enrolled_by, updated_at)
     VALUES ($1, true, NOW(), $2, true, $3, NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       consent_given = true,
       consent_at = NOW(),
       encrypted_template = EXCLUDED.encrypted_template,
       liveness_verified = true,
       enrolled_by = EXCLUDED.enrolled_by,
       updated_at = NOW()
     RETURNING user_id`,
    [params.userId, encrypted, params.enrolledBy]
  );

  await queryOne(
    `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
     VALUES ($1, 'FACE_ENROLLED', 'user', $2, $3::jsonb) RETURNING id`,
    [
      params.enrolledBy,
      params.userId,
      JSON.stringify({ consentGiven: true, encrypted: "AES-256-GCM" }),
    ]
  );
}

export async function deleteFaceTemplate(userId: string, actorId: string) {
  if (isDemoStoreActive()) {
    demoDeleteFace(userId);
    return;
  }
  await queryOne(
    `DELETE FROM biometric_profiles WHERE user_id = $1 RETURNING user_id`,
    [userId]
  );
  await queryOne(
    `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
     VALUES ($1, 'FACE_DELETED', 'user', $2, $3::jsonb) RETURNING id`,
    [
      actorId,
      userId,
      JSON.stringify({ reason: "Deleted on request" }),
    ]
  );
}

interface StoredProfileRow {
  user_id: string;
  full_name: string;
  role: UserRole;
  encrypted_template: string;
}

export async function matchFaceDescriptor(params: {
  descriptor: number[];
  challengeId?: string;
  livenessProof?: LivenessProof;
}): Promise<
  | { matched: true; userId: string; fullName: string; role: UserRole; confidence: number }
  | { matched: false; error: string; bestScore?: number }
> {
  if (isDemoStoreActive()) {
    return demoMatchFace(params);
  }
  if (!Array.isArray(params.descriptor) || params.descriptor.length !== FACE_DESCRIPTOR_LENGTH) {
    return { matched: false, error: "Invalid face capture payload." };
  }

  const liveness = await verifyAndConsumeLiveness(
    params.challengeId,
    params.livenessProof
  );
  if (!liveness.ok) {
    return { matched: false, error: liveness.error || "Liveness check failed." };
  }

  const settings = await queryOne<{ face_min_confidence: number }>(
    `SELECT face_min_confidence::float8 AS face_min_confidence FROM gym_settings WHERE id = 1`
  );
  const threshold = settings?.face_min_confidence ?? 0.82;

  const profiles = await query<StoredProfileRow>(
    `SELECT bp.user_id, u.full_name, u.role, bp.encrypted_template
     FROM biometric_profiles bp
     JOIN users u ON u.id = bp.user_id
     WHERE bp.consent_given = true AND u.is_active = true`
  );

  let best: StoredProfileRow | null = null;
  let bestScore = -1;

  for (const profile of profiles) {
    const template = decryptFaceTemplate(profile.encrypted_template);
    const score = cosineSimilarity(params.descriptor, template);
    if (score > bestScore) {
      bestScore = score;
      best = profile;
    }
  }

  if (!best || bestScore < threshold) {
    return {
      matched: false,
      error: "Face did not match an enrolled profile. Try again or use password fallback.",
      bestScore: Number(bestScore.toFixed(3)),
    };
  }

  return {
    matched: true,
    userId: best.user_id,
    fullName: best.full_name,
    role: best.role,
    confidence: Number(bestScore.toFixed(3)),
  };
}
