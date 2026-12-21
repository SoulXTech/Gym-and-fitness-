"use client";

import React, { useEffect, useState } from "react";
import { CreditCard, Radio, Usb, Wifi, X } from "lucide-react";
import {
  attachUsbHidWedgeListener,
  isWebNfcSupported,
  NfcSource,
  startWebNfcScan,
} from "@/lib/hardware/nfc/client";

export interface NfcSuccessPayload {
  user?: { id: string; fullName: string; role: string };
  redirectTo?: string;
  attendance?: {
    allowed: boolean;
    direction: string;
    message: string;
    warning?: string;
  } | null;
}

interface NfcModalProps {
  open: boolean;
  mode: "login" | "clock" | "enroll";
  clockDirection?: "in" | "out" | "auto";
  enrollTargetUserId?: string;
  enrollTargetName?: string;
  onClose: () => void;
  onSuccess: (payload: NfcSuccessPayload) => void;
}

const DEMO_CARDS = [
  { label: "Ravi S. — Active Quarterly", uid: "NFC-MEM-1001" },
  { label: "Priya M. — Expired 18 Dec (Alert Test)", uid: "NFC-MEM-1003" },
  { label: "Coach Vikram — Trainer Tag", uid: "NFC-TRN-001" },
  { label: "Maya Rao — Front Desk Tag", uid: "NFC-DSK-001" },
] as const;

export function NfcModal(props: NfcModalProps) {
  if (!props.open) return null;
  return <NfcModalInner key={`${props.mode}-${props.enrollTargetUserId || "tap"}`} {...props} />;
}

function NfcModalInner({
  mode,
  clockDirection = "auto",
  enrollTargetUserId,
  enrollTargetName,
  onClose,
  onSuccess,
}: NfcModalProps) {
  const [source, setSource] = useState<NfcSource>("simulator");
  const [cardUid, setCardUid] = useState<string>(DEMO_CARDS[0].uid);
  const [actionMode, setActionMode] = useState<"login" | "clock" | "login_and_clock">(
    mode === "clock" ? "clock" : "login_and_clock"
  );
  const [webNfcMsg, setWebNfcMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Attach USB HID wedge listener while modal is open
  useEffect(() => {
    if (source !== "usb_hid") return;
    return attachUsbHidWedgeListener((reading) => {
      setCardUid(reading.uid);
      submitTap(reading.uid, "usb_hid");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, actionMode, mode, enrollTargetUserId]);

  // Start Web NFC scan if selected
  useEffect(() => {
    if (source !== "web_nfc") return;
    let stop = () => {};
    startWebNfcScan(
      (reading) => {
        setCardUid(reading.uid);
        submitTap(reading.uid, "web_nfc");
      },
      (err) => setWebNfcMsg(err)
    ).then((cleanup) => {
      stop = cleanup;
    });
    return () => stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  async function submitTap(uidToSend: string, tapSource: NfcSource) {
    const cleanUid = uidToSend.trim().toUpperCase();
    if (!cleanUid) {
      setStatusError("Please enter or tap an NFC card UID.");
      return;
    }

    setBusy(true);
    setStatusError(null);

    try {
      if (mode === "enroll") {
        const res = await fetch("/api/hardware/nfc/enroll", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: enrollTargetUserId,
            cardUid: cleanUid,
            readerType: tapSource,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setStatusError(data.error || "Could not enroll NFC card.");
          return;
        }
        onSuccess({ user: { id: enrollTargetUserId || "", fullName: enrollTargetName || "Member", role: "member" } });
        return;
      }

      const res = await fetch("/api/hardware/nfc/tap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardUid: cleanUid,
          source: tapSource,
          mode: actionMode,
          direction: clockDirection,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusError(
          data.attendance?.message || data.error || "NFC card rejected."
        );
        return;
      }
      onSuccess(data);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "NFC tap failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nfc-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24103F]/75 p-4"
    >
      <div className="w-full max-w-[520px] rounded-[32px] bg-[#FAF8FF] text-[#24103F] border-2 border-[#24103F] p-6 sm:p-8 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3">
          <h3 id="nfc-modal-title" className="text-[24px] font-extrabold tracking-[-0.045em]">
            {mode === "enroll"
              ? `Enroll NFC card: ${enrollTargetName || "Member"}`
              : "Tap NFC card"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close NFC modal"
            className="btn-pill border-2 border-[#24103F] !px-3"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSource("simulator")}
            className={`btn-pill text-[14px] ${
              source === "simulator"
                ? "bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                : "border-2 border-[#24103F] bg-white"
            }`}
          >
            <CreditCard className="w-4 h-4" aria-hidden="true" />
            Simulator
          </button>
          <button
            type="button"
            onClick={() => setSource("usb_hid")}
            className={`btn-pill text-[14px] ${
              source === "usb_hid"
                ? "bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                : "border-2 border-[#24103F] bg-white"
            }`}
          >
            <Usb className="w-4 h-4" aria-hidden="true" />
            USB reader
          </button>
          <button
            type="button"
            onClick={() => setSource("web_nfc")}
            className={`btn-pill text-[14px] ${
              source === "web_nfc"
                ? "bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                : "border-2 border-[#24103F] bg-white"
            }`}
          >
            <Radio className="w-4 h-4" aria-hidden="true" />
            Web NFC
          </button>
          <button
            type="button"
            onClick={() => setSource("network_reader")}
            className={`btn-pill text-[14px] ${
              source === "network_reader"
                ? "bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                : "border-2 border-[#24103F] bg-white"
            }`}
          >
            <Wifi className="w-4 h-4" aria-hidden="true" />
            Network reader
          </button>
        </div>

        {source === "web_nfc" && (
          <div className="rounded-[20px] bg-[#E7DBFF] p-4 text-[14px] font-semibold">
            {isWebNfcSupported()
              ? "Web NFC active. Hold an NFC tag to the back of your Android phone."
              : webNfcMsg ||
                "Web NFC works mainly in Chrome on Android. Switch to USB reader, Network reader, or Simulator here."}
          </div>
        )}

        {source === "usb_hid" && (
          <div className="rounded-[20px] bg-[#D5F2E3] p-4 text-[14px] font-semibold">
            Plug in a USB HID keyboard-wedge NFC reader and tap a card, or paste the UID below.
          </div>
        )}

        {source === "network_reader" && (
          <div className="rounded-[20px] bg-[#FFD9C2] p-4 text-[14px] font-semibold">
            Network reader endpoint: <code>POST /api/hardware/nfc/network-event</code> (with{" "}
            <code>x-reader-key</code>). You can also test a card UID below.
          </div>
        )}

        {source === "simulator" && mode !== "enroll" && (
          <div className="flex flex-col gap-1">
            <label htmlFor="demo-nfc-select" className="font-semibold text-[14px]">
              Demo NFC tag
            </label>
            <select
              id="demo-nfc-select"
              value={cardUid}
              onChange={(e) => setCardUid(e.target.value)}
              className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white text-[#24103F]"
            >
              {DEMO_CARDS.map((card) => (
                <option key={card.uid} value={card.uid}>
                  {card.label} ({card.uid})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-col gap-1">
          <label htmlFor="nfc-uid-input" className="font-semibold text-[14px]">
            Card UID
          </label>
          <input
            id="nfc-uid-input"
            type="text"
            value={cardUid}
            onChange={(e) => setCardUid(e.target.value)}
            placeholder="NFC-MEM-1001"
            className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white text-[#24103F]"
          />
        </div>

        {mode !== "enroll" && (
          <div className="flex flex-col gap-1">
            <label htmlFor="nfc-action-mode" className="font-semibold text-[14px]">
              Action
            </label>
            <select
              id="nfc-action-mode"
              value={actionMode}
              onChange={(e) =>
                setActionMode(e.target.value as "login" | "clock" | "login_and_clock")
              }
              className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white text-[#24103F]"
            >
              <option value="login_and_clock">Sign in and clock in</option>
              <option value="login">Sign in to dashboard</option>
              <option value="clock">Clock in / out only</option>
            </select>
          </div>
        )}

        {statusError && (
          <p
            role="alert"
            className="rounded-[16px] bg-[#24103F] border-2 border-[#FF7A2F] text-white p-3 text-[14px] font-semibold"
          >
            {statusError}
          </p>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => submitTap(cardUid, source)}
          className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
        >
          {busy
            ? "Processing tap..."
            : mode === "enroll"
              ? "Assign NFC card"
              : "Tap card now"}
        </button>
      </div>
    </div>
  );
}
