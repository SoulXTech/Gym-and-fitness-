import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

export const FACE_DESCRIPTOR_LENGTH = 64;

interface EncryptedEnvelope {
  v: number;
  iv: string;
  tag: string;
  data: string;
}

function deriveAesKey(): Buffer {
  const secret =
    process.env.FACE_ENCRYPTION_KEY ||
    "irondesk-dev-face-aes-256-gcm-key-change-in-prod-2026";
  return createHash("sha256").update(secret, "utf8").digest();
}

export function normalizeDescriptor(vec: number[]): number[] {
  const norm = Math.sqrt(vec.reduce((acc, x) => acc + x * x, 0)) || 1;
  return vec.map((x) => Number((x / norm).toFixed(6)));
}

export function encryptFaceTemplate(descriptor: number[]): string {
  if (descriptor.length !== FACE_DESCRIPTOR_LENGTH) {
    throw new Error(
      `Expected ${FACE_DESCRIPTOR_LENGTH}-dim descriptor, got ${descriptor.length}`
    );
  }
  const normalized = normalizeDescriptor(descriptor);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveAesKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(normalized), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  const envelope: EncryptedEnvelope = {
    v: 1,
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64"),
  };
  return JSON.stringify(envelope);
}

export function decryptFaceTemplate(serialized: string): number[] {
  const envelope = JSON.parse(serialized) as EncryptedEnvelope;
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  const data = Buffer.from(envelope.data, "base64");

  const decipher = createDecipheriv("aes-256-gcm", deriveAesKey(), iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(data), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8")) as number[];
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

export function generateDeterministicDemoDescriptor(
  seed: string,
  jitter = 0
): number[] {
  const digest = createHash("sha256").update(seed).digest();
  const vec: number[] = [];
  for (let i = 0; i < FACE_DESCRIPTOR_LENGTH; i++) {
    const byteA = digest[i % digest.length];
    const byteB = digest[(i * 7 + 3) % digest.length];
    const signed = ((byteA ^ byteB) - 128) / 128;
    const noise = jitter === 0 ? 0 : Math.sin(i * 1.7 + jitter * 13) * jitter;
    vec.push(signed + noise);
  }
  return normalizeDescriptor(vec);
}
