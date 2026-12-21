"use client";

export interface FaceCaptureOutput {
  descriptor: number[];
  livenessScore: number;
  frameDelta: number;
  method: "webcam" | "simulator";
}

export async function generateClientDemoDescriptor(
  seed: string,
  jitter = 0
): Promise<number[]> {
  const bytes = new TextEncoder().encode(seed);
  const hashBuf = await crypto.subtle.digest("SHA-256", bytes);
  const digest = new Uint8Array(hashBuf);

  const vec: number[] = [];
  for (let i = 0; i < 64; i++) {
    const byteA = digest[i % digest.length];
    const byteB = digest[(i * 7 + 3) % digest.length];
    const signed = ((byteA ^ byteB) - 128) / 128;
    const noise = jitter === 0 ? 0 : Math.sin(i * 1.7 + jitter * 13) * jitter;
    vec.push(signed + noise);
  }
  const norm = Math.sqrt(vec.reduce((a, b) => a + b * b, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export async function captureWebcamFaceWithLiveness(
  videoEl: HTMLVideoElement
): Promise<FaceCaptureOutput> {
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 8;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas context unavailable");

  const sampleGray = (): number[] => {
    ctx.drawImage(videoEl, 0, 0, 8, 8);
    const data = ctx.getImageData(0, 0, 8, 8).data;
    const gray: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
      const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      gray.push(lum);
    }
    return gray;
  };

  const frame1 = sampleGray();
  await new Promise((r) => setTimeout(r, 420));
  const frame2 = sampleGray();

  let diffSum = 0;
  for (let i = 0; i < 64; i++) {
    diffSum += Math.abs(frame2[i] - frame1[i]);
  }
  const frameDelta = Number((diffSum / 64).toFixed(4));
  const mean = frame2.reduce((a, b) => a + b, 0) / 64;
  const centered = frame2.map((v) => v - mean);
  const norm = Math.sqrt(centered.reduce((a, b) => a + b * b, 0)) || 1;
  const descriptor = centered.map((v) => Number((v / norm).toFixed(6)));

  const livenessScore = Math.min(0.99, Math.max(0.2, 0.55 + frameDelta * 12));
  return {
    descriptor,
    livenessScore: Number(livenessScore.toFixed(2)),
    frameDelta,
    method: "webcam",
  };
}
