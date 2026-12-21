"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { HeroAbstractArt } from "./HeroAbstractArt";
import { FaceModal } from "./FaceModal";
import { NfcModal } from "./NfcModal";

const DEMO_ACCOUNTS = [
  { label: "Admin (Meera)", id: "owner@irondesk.gym" },
  { label: "Front Desk (Maya)", id: "desk@irondesk.gym" },
  { label: "Trainer (Vikram)", id: "vikram@irondesk.gym" },
  { label: "Member (Ravi)", id: "ravi@irondesk.gym" },
] as const;

export function LoginGatewayClient() {
  const router = useRouter();
  const identifierRef = useRef<HTMLInputElement>(null);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [faceOpen, setFaceOpen] = useState(false);
  const [nfcOpen, setNfcOpen] = useState(false);

  async function submitCredentials(
    clockDirection?: "in" | "out",
    overrideIdentifier?: string,
    overridePassword?: string
  ) {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: overrideIdentifier ?? identifier,
          password: overridePassword ?? password,
          clockDirection,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.attendance?.message || data.error || "Sign in failed.");
        return;
      }
      if (clockDirection && data.attendance) {
        setStatusMsg(data.attendance.message);
        return;
      }
      if (data.redirectTo) {
        router.push(data.redirectTo);
        router.refresh();
      }
    } catch {
      setErrorMsg("Network error while signing in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8FF] text-[#24103F] flex flex-col">
      <main className="flex flex-wrap items-stretch min-h-screen">
        {/* Left Violet Hardware Panel */}
        <section className="flex flex-col justify-center gap-5 flex-[1_1_420px] bg-[#4B1D7A] text-white p-6 sm:p-14">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              className="btn-pill border-2 border-white/40 text-white hover:bg-white/10 no-underline hover:no-underline text-[14px]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              IronDesk Gym
            </Link>
          </div>

          <div className="w-[min(320px,80%)] self-center my-2">
            <HeroAbstractArt />
          </div>

          <h1 className="text-[52px] sm:text-[80px] font-extrabold tracking-[-0.045em] leading-none">
            Tap in.
            <br />
            Or look up.
          </h1>
          <p className="text-[19px] text-[#E7DBFF]">
            One gateway for signing in and clocking in or out.
          </p>

          <div className="flex flex-wrap gap-4 pt-1">
            <button
              type="button"
              onClick={() => setFaceOpen(true)}
              className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] hover:bg-[#ff8e4d]"
            >
              Use Face Login
            </button>
            <button
              type="button"
              onClick={() => setNfcOpen(true)}
              className="btn-pill border-2 border-white text-white bg-transparent hover:bg-white/10"
            >
              Tap NFC card
            </button>
          </div>
        </section>

        {/* Right Sign-in & Clock-in/out Panel */}
        <section className="flex flex-col justify-center gap-4 flex-[1_1_420px] p-6 sm:p-14 max-w-160 mx-auto w-full">
          <h2 className="text-[34px] font-extrabold tracking-[-0.045em]">Sign in</h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCredentials();
            }}
            className="flex flex-col gap-3"
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="login-identifier" className="font-semibold text-[15px]">
                Email or phone
              </label>
              <input
                ref={identifierRef}
                id="login-identifier"
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="ravi@irondesk.gym or 9845020001"
                className="min-h-11 rounded-xl border border-[#6b7194] px-3 text-[16px] bg-white text-[#24103F]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="login-password" className="font-semibold text-[15px]">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-11 rounded-xl border border-[#6b7194] px-3 text-[16px] bg-white text-[#24103F]"
              />
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-2xl bg-[#24103F] border-2 border-[#FF7A2F] text-white px-4 py-3 text-[14px] font-semibold"
              >
                {errorMsg}
              </p>
            )}

            {statusMsg && (
              <div
                role="status"
                className="rounded-2xl bg-[#D5F2E3] border-2 border-[#24103F] px-4 py-3 text-[14px] font-semibold flex items-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{statusMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] hover:bg-[#ff8e4d] mt-1"
            >
              {busy ? "Signing in..." : "Sign in"}
            </button>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => submitCredentials("in")}
                className="btn-pill flex-1 border-2 border-[#24103F] text-[#24103F] hover:bg-[#E7DBFF]/60"
              >
                Clock in
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => submitCredentials("out")}
                className="btn-pill flex-1 border-2 border-[#24103F] text-[#24103F] hover:bg-[#E7DBFF]/60"
              >
                Clock out
              </button>
            </div>
          </form>

          <p className="text-[15px] leading-normal">
            Your role opens the right workspace: Admin, Front Desk, Trainer or Member.
          </p>

          <div className="rounded-3xl bg-[#E7DBFF] p-4 flex flex-col gap-2 mt-2">
            <p className="text-[13px] font-extrabold uppercase tracking-wide text-[#4B1D7A]">
              One-click demo showcase (password: irondesk123)
            </p>
            <p className="text-[13px] text-[#24103F]">
              Jump straight into any role dashboard, or test Face Login and NFC tap on the left.
            </p>
            <div className="flex flex-wrap gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setIdentifier(acc.id);
                    setPassword("irondesk123");
                    void submitCredentials(undefined, acc.id, "irondesk123");
                  }}
                  className="btn-pill !min-h-11 !px-3.5 text-[13px] bg-white border-2 border-[#24103F] text-[#24103F] hover:bg-[#FFD9C2] disabled:opacity-60"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      </main>

      <FaceModal
        open={faceOpen}
        mode="login"
        onClose={() => setFaceOpen(false)}
        onPasswordFallback={() => {
          setFaceOpen(false);
          identifierRef.current?.focus();
        }}
        onSuccess={(payload) => {
          setFaceOpen(false);
          if (payload.redirectTo) {
            router.push(payload.redirectTo);
            router.refresh();
          } else if (payload.attendance?.message) {
            setStatusMsg(payload.attendance.message);
          }
        }}
      />

      <NfcModal
        open={nfcOpen}
        mode="login"
        onClose={() => setNfcOpen(false)}
        onSuccess={(payload) => {
          setNfcOpen(false);
          if (payload.redirectTo) {
            router.push(payload.redirectTo);
            router.refresh();
          } else if (payload.attendance?.message) {
            setStatusMsg(payload.attendance.message);
          }
        }}
      />
    </div>
  );
}
