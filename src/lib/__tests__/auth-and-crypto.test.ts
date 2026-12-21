import test from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  normalizePhone,
} from "../auth/password";
import {
  createSessionToken,
  verifySessionToken,
  roleHomePath,
} from "../auth/session";
import {
  encryptFaceTemplate,
  decryptFaceTemplate,
  cosineSimilarity,
  generateDeterministicDemoDescriptor,
} from "../hardware/face/crypto";

test("password hashing and phone normalization", () => {
  const hashed = hashPassword("irondesk123");
  assert.equal(verifyPassword("irondesk123", hashed), true);
  assert.equal(verifyPassword("wrongpass", hashed), false);
  assert.equal(normalizePhone("+91 98450 20001"), "9845020001");
  assert.equal(normalizePhone("09845020001"), "9845020001");
});

test("session token HMAC signing and tampering rejection", () => {
  const token = createSessionToken("user-123", "front_desk");
  const payload = verifySessionToken(token);
  assert.ok(payload);
  assert.equal(payload.uid, "user-123");
  assert.equal(payload.role, "front_desk");
  assert.equal(verifySessionToken(token + "tampered"), null);
  assert.equal(roleHomePath("admin"), "/admin");
  assert.equal(roleHomePath("front_desk"), "/front-desk");
  assert.equal(roleHomePath("trainer"), "/trainer");
  assert.equal(roleHomePath("member"), "/member");
});

test("AES-256-GCM face template encryption and cosine similarity", () => {
  const original = generateDeterministicDemoDescriptor("face-ravi-sharma");
  const encrypted = encryptFaceTemplate(original);
  assert.ok(!encrypted.includes("face-ravi-sharma"));
  const decrypted = decryptFaceTemplate(encrypted);
  const sameScore = cosineSimilarity(
    generateDeterministicDemoDescriptor("face-ravi-sharma", 0.015),
    decrypted
  );
  const strangerScore = cosineSimilarity(
    generateDeterministicDemoDescriptor("face-stranger-unknown"),
    decrypted
  );
  assert.ok(sameScore > 0.95, `Expected high match score, got ${sameScore}`);
  assert.ok(strangerScore < 0.7, `Expected low stranger score, got ${strangerScore}`);
});
