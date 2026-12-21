"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, ShieldCheck, Sparkles, X, KeyRound } from "lucide-react";
import {
  captureWebcamFaceWithLiveness,
  generateClientDemoDescriptor,
} from "@/lib/hardware/face/client";

export interface FaceSuccessPayload {
  user?: { id: string; fullName: string; role: string };
  redirectTo?: string;
  confidence?: number;
  attendance?: {
    allowed: boolean;
    direction: string;
    message: string;
    warning?: string;
  } | null;
}

interface FaceModalProps {
  open: boolean;
  mode: "login" | "clock" | "enroll";
  clockDirection?: "in" | "out" | "auto";
  enrollTargetUserId?: string;
  enrollTargetName?: string;
  onClose: () => void;
  onSuccess: (payload: FaceSuccessPayload) => void;
  onPasswordFallback?: () => void;
}

const DEMO_FACE_IDENTITIES = [
  { label: "Ravi S. (Member)", seed: "face-ravi-sharma" },
  { label: "Neha D. (Member)", seed: "face-neha-desai" },
  { label: "Coach Vikram (Trainer)", seed: "face-coach-vikram" },
  { label: "Unenrolled Stranger", seed: "face-stranger-unknown" },
] as const;

export function FaceModal(props: FaceModalProps) {
  if (!props.open) return null;
  return <FaceModalInner key={`${props.mode}-${props.enrollTargetUserId || "login"}`} {...props} />;
}

function FaceModalInner({
  mode,
  clockDirection = "auto",
  enrollTargetUserId,
  enrollTargetName,
  onClose,
  onSuccess,
  onPasswordFallback,
}: FaceModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [adapterMode, setAdapterMode] = useState<"simulator" | "webcam">("simulator");
  const [selectedSeed, setSelectedSeed] = useState<string>(DEMO_FACE_IDENTITIES[0].seed);
  const [simulateSpoof, setSimulateSpoof] = useState(false);
  const [consentGiven, setConsentGiven] = useState(false);
  const [challenge, setChallenge] = useState<{
    id: string;
    prompt: string;
  } | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [actionMode, setActionMode] = useState<"login" | "clock" | "login_and_clock">(
    mode === "clock" ? "clock" : "login"
  );

  async function refreshChallenge() {
    const res = await fetch("/api/hardware/face/challenge", { method: "POST" });
    const data = await res.json();
    if (res.ok && data.challenge) {
      setChallenge({ id: data.challenge.id, prompt: data.challenge.prompt });
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/hardware/face/challenge", { method: "POST" })
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data.challenge) {
          setChallenge({ id: data.challenge.id, prompt: data.challenge.prompt });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (adapterMode !== "webcam") {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "user", width: 480, height: 360 } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        setCameraError(
          "Camera unavailable or permission denied. Switch to Simulator or use password fallback."
        );
      });

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [adapterMode]);

  async function handleRunFaceCheck() {
    if (mode === "enroll" && !consentGiven) {
      setStatusError("Please confirm explicit member consent before enrolling.");
      return;
    }

    setBusy(true);
    setStatusError(null);
    try {
      let currentChallenge = challenge;
      if (!currentChallenge) {
        const cRes = await fetch("/api/hardware/face/challenge", { method: "POST" });
        const cData = await cRes.json();
        currentChallenge = cData.challenge;
      }

      let descriptor: number[];
      let livenessProof: {
        passed: boolean;
        score: number;
        method: "webcam" | "simulator";
        frameDelta?: number;
      };

      if (adapterMode === "webcam") {
        if (!videoRef.current) throw new Error("Webcam preview not ready.");
        const captured = await captureWebcamFaceWithLiveness(videoRef.current);
        descriptor = captured.descriptor;
        livenessProof = {
          passed: captured.frameDelta >= 0.008,
          score: captured.livenessScore,
          method: "webcam",
          frameDelta: captured.frameDelta,
        };
      } else {
        const seed =
          mode === "enroll" && enrollTargetUserId
            ? `face-user-${enrollTargetUserId}`
            : selectedSeed;
        descriptor = await generateClientDemoDescriptor(seed, 0.015);
        livenessProof = simulateSpoof
          ? { passed: false, score: 0.22, method: "simulator" }
          : { passed: true, score: 0.94, method: "simulator" };
      }

      if (mode === "enroll") {
        const res = await fetch("/api/hardware/face/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: enrollTargetUserId,
            consentGiven,
            descriptor,
            challengeId: currentChallenge?.id,
            livenessProof,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setStatusError(data.error || "Face enrollment failed.");
          await refreshChallenge();
          return;
        }
        onSuccess({ user: { id: enrollTargetUserId || "", fullName: enrollTargetName || "Member", role: "member" } });
        return;
      }

      const res = await fetch("/api/hardware/face/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          descriptor,
          challengeId: currentChallenge?.id,
          livenessProof,
          mode: actionMode,
          direction: clockDirection,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusError(data.error || data.attendance?.message || "Face check failed.");
        await refreshChallenge();
        return;
      }
      onSuccess(data);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Face check error");
      await refreshChallenge().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="face-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24103F]/75 p-4"
    >
      <div className="w-full max-w-[500px] rounded-[32px] bg-[#FAF8FF] text-[#24103F] border-2 border-[#24103F] p-6 sm:p-8 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3">
          <h3 id="face-modal-title" className="text-[24px] font-extrabold tracking-[-0.045em]">
            {mode === "enroll"
              ? `Enroll face: ${enrollTargetName || "Member"}`
              : "Face verification"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close face modal"
            className="btn-pill border-2 border-[#24103F] !px-3"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAdapterMode("simulator")}
            className={`btn-pill flex-1 ${
              adapterMode === "simulator"
                ? "bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                : "border-2 border-[#24103F] bg-white text-[#24103F]"
            }`}
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            Simulator
          </button>
          <button
            type="button"
            onClick={() => setAdapterMode("webcam")}
            className={`btn-pill flex-1 ${
              adapterMode === "webcam"
                ? "bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                : "border-2 border-[#24103F] bg-white text-[#24103F]"
            }`}
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            Live camera
          </button>
        </div>

        {challenge && (
          <div className="rounded-[20px] bg-[#E7DBFF] p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 mt-0.5 shrink-0 text-[#4B1D7A]" aria-hidden="true" />
            <div className="text-[14px]">
              <p className="font-extrabold">Liveness prompt</p>
              <p className="font-semibold">{challenge.prompt}</p>
            </div>
          </div>
        )}

        {adapterMode === "webcam" ? (
          <div className="rounded-[24px] bg-[#24103F] overflow-hidden aspect-[4/3] flex items-center justify-center">
            {cameraError ? (
              <p className="p-4 text-center text-[#FFD9C2] text-[14px] font-semibold">
                {cameraError}
              </p>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            )}
          </div>
        ) : (
          <div className="rounded-[24px] bg-white border-2 border-[#E7DBFF] p-4 flex flex-col gap-3">
            {mode !== "enroll" && (
              <div className="flex flex-col gap-1">
                <label htmlFor="sim-face-select" className="font-semibold text-[14px]">
                  Demo face identity
                </label>
                <select
                  id="sim-face-select"
                  value={selectedSeed}
                  onChange={(e) => setSelectedSeed(e.target.value)}
                  className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white text-[#24103F]"
                >
                  {DEMO_FACE_IDENTITIES.map((item) => (
                    <option key={item.seed} value={item.seed}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="flex items-center gap-3 min-h-[44px] cursor-pointer text-[14px] font-semibold">
              <input
                type="checkbox"
                checked={simulateSpoof}
                onChange={(e) => setSimulateSpoof(e.target.checked)}
                className="w-5 h-5 accent-[#24103F]"
              />
              Simulate static photo spoof (tests liveness rejection)
            </label>
          </div>
        )}

        {mode !== "enroll" && (
          <div className="flex flex-col gap-1">
            <label htmlFor="face-action-mode" className="font-semibold text-[14px]">
              Action
            </label>
            <select
              id="face-action-mode"
              value={actionMode}
              onChange={(e) =>
                setActionMode(e.target.value as "login" | "clock" | "login_and_clock")
              }
              className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white text-[#24103F]"
            >
              <option value="login">Sign in to dashboard</option>
              <option value="login_and_clock">Sign in and clock in</option>
              <option value="clock">Clock in / out only</option>
            </select>
          </div>
        )}

        {mode === "enroll" && (
          <label className="flex items-start gap-3 rounded-[20px] bg-[#D5F2E3] p-4 cursor-pointer text-[14px] font-semibold">
            <input
              type="checkbox"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="w-5 h-5 mt-0.5 accent-[#24103F] shrink-0"
            />
            <span>
              Member consent: I agree to store an AES-256-GCM encrypted face template for IronDesk check-in and login, and know I can delete it at any time.
            </span>
          </label>
        )}

        {statusError && (
          <p
            role="alert"
            className="rounded-[16px] bg-[#24103F] border-2 border-[#FF7A2F] text-white p-3 text-[14px] font-semibold"
          >
            {statusError}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleRunFaceCheck}
            className="btn-pill flex-1 bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
          >
            {busy
              ? "Verifying..."
              : mode === "enroll"
                ? "Verify liveness & save"
                : "Verify face"}
          </button>

          {onPasswordFallback && (
            <button
              type="button"
              onClick={onPasswordFallback}
              className="btn-pill border-2 border-[#24103F] text-[#24103F]"
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              Use password
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
