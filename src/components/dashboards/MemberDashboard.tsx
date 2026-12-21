"use client";

import React, { useState } from "react";
import { Download, ShieldAlert, Trash2, UserCheck } from "lucide-react";
import { DashboardShell, DashboardTab } from "@/components/DashboardShell";
import { FaceModal } from "@/components/FaceModal";
import type { MemberOverviewData } from "@/lib/queries/member";
import {
  DataRow,
  formatInr,
  formatShortDate,
  formatTimeOnly,
  formatWeekdayShortDate,
  StatCard,
  TintedPanel,
} from "./ui";

const TABS: DashboardTab[] = [
  { id: "membership", label: "My membership" },
  { id: "receipts", label: "Receipts" },
  { id: "attendance", label: "Attendance" },
];

export function MemberDashboard({ initialData }: { initialData: MemberOverviewData }) {
  const [data, setData] = useState<MemberOverviewData>(initialData);
  const [activeTab, setActiveTab] = useState("membership");
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const res = await fetch("/api/member/overview");
    if (res.ok) {
      setData(await res.json());
    }
  }

  function downloadReceipt(receipt: MemberOverviewData["receipts"][number]) {
    const lines = [
      "IRONDESK GYM — PAYMENT RECEIPT",
      "----------------------------------------",
      `Receipt No : ${receipt.receiptNumber}`,
      `Member     : ${data.profile.fullName}`,
      `Phone      : ${data.profile.phone}`,
      `Plan       : ${receipt.planName || data.profile.planName}`,
      `Amount     : ${formatInr(receipt.amountInr)}`,
      `Method     : ${receipt.method}`,
      `Status     : ${receipt.status.toUpperCase()}`,
      `Date       : ${formatShortDate(receipt.paidAt)}`,
      `Notes      : ${receipt.notes || "Membership payment"}`,
      "----------------------------------------",
      "Thank you for training at IronDesk Gym!",
    ].join("\n");

    const blob = new Blob([lines], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${receipt.receiptNumber}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDeleteFaceProfile() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/hardware/face/profile", { method: "DELETE" });
      const body = await res.json();
      if (res.ok) {
        setStatusMsg(body.message || "Your face profile has been permanently deleted.");
        await refresh();
      } else {
        setStatusMsg(body.error || "Could not delete face profile.");
      }
    } finally {
      setBusy(false);
    }
  }

  const statusDisplay =
    data.profile.status.charAt(0).toUpperCase() + data.profile.status.slice(1);

  const latestPaidReceipt = data.receipts.find((r) => r.status === "paid") ?? data.receipts[0];

  // Pair daily attendance entries into check-in -> check-out display windows
  const pairedVisits = (() => {
    const byDate = new Map<string, { dateLabel: string; times: string[]; method: string }>();
    for (const item of [...data.attendance].reverse()) {
      const dayKey = item.recordedAt.slice(0, 10);
      const entry = byDate.get(dayKey) || {
        dateLabel: formatWeekdayShortDate(item.recordedAt),
        times: [],
        method: item.method,
      };
      if (item.direction === "denied") {
        entry.times.push(`Denied (${item.denialReason || "expired"})`);
      } else {
        entry.times.push(`${item.direction === "in" ? "In" : "Out"} ${formatTimeOnly(item.recordedAt)}`);
      }
      byDate.set(dayKey, entry);
    }
    return Array.from(byDate.values()).reverse();
  })();

  return (
    <DashboardShell
      tabs={TABS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      bannerTitle={`Hi ${data.profile.firstName}`}
      bannerSubtitle={
        data.profile.trainerName
          ? `Coach: ${data.profile.trainerName} · PT sessions left: ${data.profile.ptSessionsLeft} of ${data.profile.ptSessionsTotal}`
          : undefined
      }
      userName={data.profile.fullName}
      userRoleLabel="Member"
    >
      <div className="flex flex-wrap gap-4">
        <StatCard label="Plan" value={data.profile.planName} bg="#FF7A2F" />
        <StatCard label="Status" value={statusDisplay} bg="#E7DBFF" />
        <StatCard
          label="Expires"
          value={formatShortDate(data.profile.expiresAt)}
          bg="#9BE8C4"
        />
        <StatCard
          label="Visits this month"
          value={data.profile.visitsThisMonth}
          bg="#FFD9C2"
        />
      </div>

      {statusMsg && (
        <div
          role="status"
          className="rounded-[20px] bg-[#D5F2E3] border-2 border-[#24103F] px-5 py-3 font-semibold"
        >
          {statusMsg}
        </div>
      )}

      {activeTab === "membership" && (
        <div className="flex flex-wrap items-stretch gap-4">
          <TintedPanel title="Payment receipts" bg="#FFD9C2">
            <div>
              {data.receipts.slice(0, 4).map((r) => (
                <DataRow
                  key={r.id}
                  left={`${formatShortDate(r.paidAt)}, ${r.method}`}
                  right={
                    r.status === "due"
                      ? `${formatInr(r.amountInr)} due`
                      : formatInr(r.amountInr)
                  }
                />
              ))}
              {data.receipts.length === 0 && <p>No payment records yet.</p>}
            </div>
            <div className="flex flex-wrap gap-2 mt-auto pt-2">
              {latestPaidReceipt && (
                <button
                  type="button"
                  onClick={() => downloadReceipt(latestPaidReceipt)}
                  className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Download latest receipt
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("receipts")}
                className="btn-pill border-2 border-[#24103F] text-[#24103F]"
              >
                All receipts
              </button>
            </div>
          </TintedPanel>

          <TintedPanel title="Attendance history" bg="#E7DBFF">
            <div>
              {pairedVisits.slice(0, 5).map((v, idx) => (
                <DataRow
                  key={idx}
                  left={v.dateLabel}
                  right={v.times.join(" · ")}
                />
              ))}
              {pairedVisits.length === 0 && <p>No visits recorded yet.</p>}
            </div>
            <div className="flex flex-wrap gap-2 mt-auto pt-2">
              <button
                type="button"
                onClick={() => setActiveTab("attendance")}
                className="btn-pill border-2 border-[#24103F] text-[#24103F]"
              >
                Full history
              </button>
            </div>
          </TintedPanel>

          <TintedPanel title="Face & NFC access" bg="#D5F2E3">
            <div>
              <DataRow
                left="NFC keycards"
                right={
                  data.nfcCards.length > 0
                    ? data.nfcCards.map((c) => c.cardUid).join(", ")
                    : "None assigned"
                }
              />
              <DataRow
                left="Face Login"
                right={
                  data.biometrics.enrolled
                    ? "Enrolled (AES-256-GCM)"
                    : "Not enrolled"
                }
              />
              {data.biometrics.consentAt && (
                <DataRow
                  left="Consent recorded"
                  right={formatShortDate(data.biometrics.consentAt)}
                />
              )}
            </div>
            <div className="flex flex-wrap gap-2 mt-auto pt-2">
              <button
                type="button"
                onClick={() => setFaceModalOpen(true)}
                className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
              >
                <UserCheck className="w-4 h-4" aria-hidden="true" />
                {data.biometrics.enrolled ? "Re-enroll face" : "Enroll face with consent"}
              </button>
              {data.biometrics.enrolled && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDeleteFaceProfile}
                  className="btn-pill border-2 border-[#24103F] text-[#24103F]"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  Delete face data
                </button>
              )}
            </div>
          </TintedPanel>
        </div>
      )}

      {activeTab === "receipts" && (
        <TintedPanel title="All payment receipts" bg="#FFFFFF" bordered>
          <div className="flex flex-col divide-y divide-[#24103F]/15">
            {data.receipts.map((r) => (
              <div
                key={r.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="font-extrabold">
                    {r.receiptNumber} · {r.planName || "Membership"} ({r.method})
                  </p>
                  <p className="text-[14px] text-[#4B1D7A] font-semibold">
                    {r.paidAt ? formatShortDate(r.paidAt) : "Payment due"} · {r.notes || "Plan payment"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <strong className="text-[18px]">{formatInr(r.amountInr)}</strong>
                  <button
                    type="button"
                    onClick={() => downloadReceipt(r)}
                    className="btn-pill border-2 border-[#24103F] text-[#24103F] !px-4 text-[14px]"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Receipt
                  </button>
                </div>
              </div>
            ))}
          </div>
        </TintedPanel>
      )}

      {activeTab === "attendance" && (
        <TintedPanel title="Attendance log" bg="#E7DBFF">
          <div>
            {data.attendance.map((item) => (
              <DataRow
                key={item.id}
                left={
                  <span className="flex items-center gap-2">
                    {item.direction === "denied" && (
                      <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    {formatWeekdayShortDate(item.recordedAt)} · {formatTimeOnly(item.recordedAt)} ({item.method.toUpperCase()})
                  </span>
                }
                right={
                  item.direction === "denied"
                    ? `Denied: ${item.denialReason || "Check desk"}`
                    : item.direction === "in"
                      ? "Checked in"
                      : "Checked out"
                }
              />
            ))}
          </div>
        </TintedPanel>
      )}

      <FaceModal
        open={faceModalOpen}
        mode="enroll"
        enrollTargetUserId={data.profile.userId}
        enrollTargetName={data.profile.fullName}
        onClose={() => setFaceModalOpen(false)}
        onSuccess={async () => {
          setFaceModalOpen(false);
          setStatusMsg("Your face profile was encrypted and saved with your consent.");
          await refresh();
        }}
      />
    </DashboardShell>
  );
}
