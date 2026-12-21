"use client";

import React, { useState } from "react";
import { CreditCard, Plus, Save, ScanFace, Trash2, Wifi } from "lucide-react";
import { DashboardShell, DashboardTab } from "@/components/DashboardShell";
import { FaceModal } from "@/components/FaceModal";
import { NfcModal } from "@/components/NfcModal";
import type { SessionUser, StaffPermissionKey } from "@/lib/auth/session";
import type { AdminOverviewData } from "@/lib/queries/admin";
import {
  DataRow,
  formatCompactInr,
  formatInr,
  formatShortDate,
  StatCard,
  TintedPanel,
} from "./ui";

const TABS: DashboardTab[] = [
  { id: "overview", label: "Overview" },
  { id: "plans", label: "Plans and pricing" },
  { id: "staff", label: "Staff and permissions" },
  { id: "finances", label: "Finances" },
  { id: "hardware", label: "Hardware" },
  { id: "settings", label: "Gym settings" },
];

const PERMISSION_LABELS: Array<{ key: StaffPermissionKey; label: string }> = [
  { key: "can_register_members", label: "Register members" },
  { key: "can_log_payments", label: "Log payments" },
  { key: "can_freeze_renew", label: "Freeze & renew" },
  { key: "can_enroll_hardware", label: "Enroll NFC / Face" },
  { key: "can_manage_trials", label: "Walk-ins & trials" },
  { key: "can_override_access", label: "Override entry blocks" },
  { key: "can_manage_plans", label: "Edit plans" },
  { key: "can_manage_staff", label: "Manage staff" },
];

const ACCESS_RULE_LABEL: Record<string, string> = {
  block_expired: "Block expired",
  warn_only: "Warn only",
  grace_3d: "3-day grace",
};

export function AdminDashboard({
  user,
  initialData,
}: {
  user: SessionUser;
  initialData: AdminOverviewData;
}) {
  const [data, setData] = useState<AdminOverviewData>(initialData);
  const [activeTab, setActiveTab] = useState("overview");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Plan edit drafts
  const [planDrafts, setPlanDrafts] = useState<
    Record<number, { priceInr: number; durationDays: number; ptSessions: number; freezeDays: number }>
  >(() =>
    Object.fromEntries(
      initialData.plans.map((p) => [
        p.id,
        {
          priceInr: p.price_inr,
          durationDays: p.duration_days,
          ptSessions: p.pt_sessions_included,
          freezeDays: p.freeze_days_allowed,
        },
      ])
    )
  );

  // Add staff form
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [staffRole, setStaffRole] = useState<"front_desk" | "trainer" | "admin">("front_desk");
  const [staffShift, setStaffShift] = useState("Morning 5:30 am – 2 pm");

  // Settings form
  const [settingsForm, setSettingsForm] = useState({
    gymName: initialData.settings.gym_name,
    tagline: initialData.settings.tagline,
    address: initialData.settings.address,
    phone: initialData.settings.phone,
    weekdayHours: initialData.settings.weekday_hours,
    sundayHours: initialData.settings.sunday_hours,
    trialDays: initialData.settings.trial_days,
    accessRule: initialData.settings.access_rule,
    faceLivenessRequired: initialData.settings.face_liveness_required,
    faceMinConfidence: initialData.settings.face_min_confidence,
  });

  // Add device form
  const [devName, setDevName] = useState("");
  const [devType, setDevType] = useState<"network_reader" | "usb_hid" | "web_nfc" | "face_kiosk">("network_reader");
  const [devLocation, setDevLocation] = useState("");
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);

  // Hardware enrollment modals
  const [nfcModal, setNfcModal] = useState<{ open: boolean; userId?: string; userName?: string }>({ open: false });
  const [faceModal, setFaceModal] = useState<{ open: boolean; userId?: string; userName?: string }>({ open: false });

  async function refresh() {
    const res = await fetch("/api/admin/overview");
    if (res.ok) {
      const next: AdminOverviewData = await res.json();
      setData(next);
    }
  }

  function clearMsgs() {
    setStatusMsg(null);
    setErrorMsg(null);
  }

  async function savePlan(planId: number) {
    clearMsgs();
    setBusy(true);
    try {
      const d = planDrafts[planId];
      const res = await fetch(`/api/admin/plans/${planId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          priceInr: d.priceInr,
          durationDays: d.durationDays,
          ptSessionsIncluded: d.ptSessions,
          freezeDaysAllowed: d.freezeDays,
        }),
      });
      if (res.ok) {
        setStatusMsg("Plan pricing updated (live on landing page too).");
        await refresh();
      } else {
        const b = await res.json();
        setErrorMsg(b.error || "Could not update plan.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    clearMsgs();
    setBusy(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: staffName,
          email: staffEmail,
          phone: staffPhone,
          role: staffRole,
          shiftLabel: staffShift,
        }),
      });
      const b = await res.json();
      if (res.ok) {
        setStatusMsg(`Added ${staffName} (${staffRole.replace("_", " ")}). Default password: irondesk123`);
        setStaffName("");
        setStaffEmail("");
        setStaffPhone("");
        await refresh();
      } else {
        setErrorMsg(b.error || "Could not add staff.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function togglePermission(staffId: string, key: StaffPermissionKey, nextVal: boolean) {
    clearMsgs();
    const res = await fetch(`/api/admin/staff/${staffId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permissions: { [key]: nextVal } }),
    });
    if (res.ok) {
      setStatusMsg("Staff permission updated on server.");
      await refresh();
    }
  }

  async function toggleStaffActive(staffId: string, nextVal: boolean) {
    clearMsgs();
    const res = await fetch(`/api/admin/staff/${staffId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: nextVal }),
    });
    if (res.ok) {
      setStatusMsg(nextVal ? "Staff account reactivated." : "Staff account deactivated.");
      await refresh();
    }
  }

  async function saveSettings(e?: React.FormEvent) {
    e?.preventDefault();
    clearMsgs();
    setBusy(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settingsForm),
      });
      if (res.ok) {
        setStatusMsg("Settings & access rules saved.");
        await refresh();
      } else {
        const b = await res.json();
        setErrorMsg(b.error || "Failed to save settings.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAddDevice(e: React.FormEvent) {
    e.preventDefault();
    clearMsgs();
    setGeneratedKey(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: devName,
          deviceType: devType,
          location: devLocation,
        }),
      });
      const b = await res.json();
      if (res.ok) {
        setStatusMsg(`Registered hardware device: ${devName}.`);
        if (b.generatedApiKey) setGeneratedKey(b.generatedApiKey);
        setDevName("");
        setDevLocation("");
        await refresh();
      } else {
        setErrorMsg(b.error || "Could not add device.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSettlePayment(paymentId: string) {
    clearMsgs();
    const res = await fetch("/api/front-desk/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentId, method: "UPI" }),
    });
    if (res.ok) {
      setStatusMsg("Marked overdue due as paid.");
      await refresh();
    }
  }

  async function handleDeleteFace(userId: string, fullName: string) {
    clearMsgs();
    const res = await fetch(`/api/hardware/face/profile?userId=${encodeURIComponent(userId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setStatusMsg(`Deleted face profile for ${fullName}.`);
      await refresh();
    }
  }

  const maxChartCount = Math.max(1, ...data.weeklyAttendance.map((d) => d.count));

  return (
    <DashboardShell
      tabs={TABS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      bannerTitle="Business today"
      userName={user.fullName}
      userRoleLabel="Admin"
    >
      <div className="flex flex-wrap gap-4">
        <StatCard label="Active members" value={data.stats.activeMembers} bg="#FF7A2F" />
        <StatCard
          label={`Revenue, ${data.stats.monthLabel}`}
          value={formatCompactInr(data.stats.monthRevenueInr)}
          bg="#E7DBFF"
        />
        <StatCard
          label="Renewals in 7 days"
          value={data.stats.upcomingRenewals7d}
          bg="#9BE8C4"
        />
        <StatCard
          label="Overdue dues"
          value={formatInr(data.stats.overdueDuesTotalInr)}
          bg="#FFD9C2"
        />
      </div>

      {statusMsg && (
        <div role="status" className="rounded-[20px] bg-[#D5F2E3] border-2 border-[#24103F] px-5 py-3 font-semibold">
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-[20px] bg-[#24103F] border-2 border-[#FF7A2F] text-white px-5 py-3 font-semibold">
          {errorMsg}
        </div>
      )}

      {activeTab === "overview" && (
        <>
          <section className="rounded-[24px] bg-white border-2 border-[#E7DBFF] p-5 sm:p-6">
            <h2 className="text-[24px] font-extrabold tracking-[-0.045em] mb-4">
              Check-ins this week
            </h2>
            <div className="flex items-end gap-2 sm:gap-4 h-[150px]" aria-label="Weekly check-in bar chart">
              {data.weeklyAttendance.map((bar) => {
                const heightPx = Math.max(12, Math.round((bar.count / maxChartCount) * 105));
                return (
                  <div key={bar.dayLabel} className="flex-1 flex flex-col justify-end items-center gap-1.5">
                    <span className="text-[14px] font-extrabold">{bar.count}</span>
                    <div
                      className="w-full rounded-[12px] transition-all"
                      style={{ height: `${heightPx}px`, backgroundColor: bar.color }}
                      title={`${bar.dayLabel}: ${bar.count} check-ins`}
                    />
                    <span className="text-[14px] font-semibold">{bar.dayLabel}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="flex flex-wrap items-stretch gap-4">
            <TintedPanel title="Payments and dues" bg="#FFD9C2">
              <div>
                {data.payments
                  .filter((p) => p.status === "paid")
                  .slice(0, 2)
                  .map((p) => (
                    <DataRow
                      key={p.id}
                      left={`${p.memberName}, ${p.method}`}
                      right={`${formatInr(p.amountInr)} paid`}
                    />
                  ))}
                {data.overdueDues.slice(0, 2).map((d) => (
                  <DataRow
                    key={d.paymentId}
                    left={`${d.fullName}, ${d.daysLate} days late`}
                    right={`${formatInr(d.amountInr)} due`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-2 mt-auto pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("finances")}
                  className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                >
                  Open payment log
                </button>
              </div>
            </TintedPanel>

            <TintedPanel title="Manage" bg="#E7DBFF">
              <div>
                <DataRow left="Membership plans" right={`${data.stats.activePlansCount} active`} />
                <DataRow left="Staff accounts" right={data.stats.staffCount} />
                <DataRow left="NFC cards assigned" right={data.stats.nfcCardsAssigned} />
                <DataRow left="Face profiles enrolled" right={data.stats.faceProfilesEnrolled} />
                <DataRow
                  left="Access rule"
                  right={ACCESS_RULE_LABEL[data.settings.access_rule] || data.settings.access_rule}
                />
              </div>
              <div className="flex flex-wrap gap-2 mt-auto pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("plans")}
                  className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                >
                  Edit plans
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("staff")}
                  className="btn-pill border-2 border-[#24103F]"
                >
                  Add staff
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("hardware")}
                  className="btn-pill border-2 border-[#24103F]"
                >
                  Hardware
                </button>
              </div>
            </TintedPanel>
          </div>
        </>
      )}

      {activeTab === "plans" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {data.plans.map((plan) => {
            const draft = planDrafts[plan.id] || {
              priceInr: plan.price_inr,
              durationDays: plan.duration_days,
              ptSessions: plan.pt_sessions_included,
              freezeDays: plan.freeze_days_allowed,
            };
            return (
              <TintedPanel
                key={plan.id}
                title={plan.name}
                bg={
                  plan.card_theme === "tangerine"
                    ? "#FFD9C2"
                    : plan.card_theme === "violet"
                      ? "#E7DBFF"
                      : "#FFFFFF"
                }
                bordered={plan.card_theme === "white"}
              >
                <div className="flex flex-col gap-2">
                  <label className="text-[14px] font-semibold">
                    Price (₹)
                    <input
                      type="number"
                      value={draft.priceInr}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, priceInr: Number(e.target.value) },
                        }))
                      }
                      className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
                    />
                  </label>
                  <label className="text-[14px] font-semibold">
                    Duration (days)
                    <input
                      type="number"
                      value={draft.durationDays}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, durationDays: Number(e.target.value) },
                        }))
                      }
                      className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
                    />
                  </label>
                  <label className="text-[14px] font-semibold">
                    PT sessions included
                    <input
                      type="number"
                      value={draft.ptSessions}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, ptSessions: Number(e.target.value) },
                        }))
                      }
                      className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
                    />
                  </label>
                  <label className="text-[14px] font-semibold">
                    Freeze days allowed
                    <input
                      type="number"
                      value={draft.freezeDays}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, freezeDays: Number(e.target.value) },
                        }))
                      }
                      className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => savePlan(plan.id)}
                  className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] mt-auto self-start"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  Save {plan.name}
                </button>
              </TintedPanel>
            );
          })}
        </div>
      )}

      {activeTab === "staff" && (
        <div className="flex flex-col gap-4">
          <TintedPanel title="Add staff account" bg="#E7DBFF">
            <form onSubmit={handleAddStaff} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="st-name" className="text-[14px] font-semibold">Full name</label>
                <input id="st-name" required value={staffName} onChange={(e) => setStaffName(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="st-phone" className="text-[14px] font-semibold">Phone</label>
                <input id="st-phone" type="tel" required value={staffPhone} onChange={(e) => setStaffPhone(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="st-email" className="text-[14px] font-semibold">Email</label>
                <input id="st-email" type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="st-role" className="text-[14px] font-semibold">Role</label>
                <select id="st-role" value={staffRole} onChange={(e) => setStaffRole(e.target.value as "front_desk" | "trainer" | "admin")} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white">
                  <option value="front_desk">Front Desk</option>
                  <option value="trainer">Trainer</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div className="flex flex-col gap-1 sm:col-span-2">
                <label htmlFor="st-shift" className="text-[14px] font-semibold">Shift label</label>
                <input id="st-shift" value={staffShift} onChange={(e) => setStaffShift(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
              </div>
              <div className="sm:col-span-3">
                <button type="submit" disabled={busy} className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]">
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Create staff account
                </button>
              </div>
            </form>
          </TintedPanel>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.staff.map((member) => (
              <section key={member.id} className="rounded-[24px] bg-white border-2 border-[#E7DBFF] p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[20px] font-extrabold">{member.fullName}</h3>
                    <p className="text-[14px] text-[#4B1D7A] font-semibold">
                      {member.role.replace("_", " ")} · {member.phone} {member.shiftLabel ? `· ${member.shiftLabel}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleStaffActive(member.id, !member.isActive)}
                    className={`btn-pill !px-3.5 text-[13px] ${
                      member.isActive
                        ? "bg-[#9BE8C4] border-2 border-[#24103F]"
                        : "bg-[#24103F] border-2 border-[#24103F] text-white"
                    }`}
                  >
                    {member.isActive ? "Active" : "Disabled"}
                  </button>
                </div>

                {member.role !== "admin" ? (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {PERMISSION_LABELS.map((perm) => (
                      <label key={perm.key} className="flex items-center gap-2 text-[13px] font-semibold min-h-[36px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={member.permissions[perm.key]}
                          onChange={(e) => togglePermission(member.id, perm.key, e.target.checked)}
                          className="w-4 h-4 accent-[#24103F]"
                        />
                        {perm.label}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-[14px] font-semibold text-[#4B1D7A]">
                    Full owner permissions enabled.
                  </p>
                )}
              </section>
            ))}
          </div>
        </div>
      )}

      {activeTab === "finances" && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-stretch gap-4">
            <TintedPanel title="Upcoming renewals (7 days)" bg="#9BE8C4">
              <div>
                {data.upcomingRenewals.map((r) => (
                  <DataRow
                    key={r.userId}
                    left={`${r.fullName} (${r.planName || "Plan"})`}
                    right={`In ${r.daysLeft}d (${formatShortDate(r.expiresAt)})`}
                  />
                ))}
                {data.upcomingRenewals.length === 0 && <p>No plans expiring in the next 7 days.</p>}
              </div>
            </TintedPanel>

            <TintedPanel title="Overdue dues" bg="#FFD9C2">
              <div className="flex flex-col gap-2">
                {data.overdueDues.map((d) => (
                  <div key={d.paymentId} className="flex items-center justify-between gap-2 border-b border-[#24103F]/15 py-2 last:border-b-0">
                    <div>
                      <p className="font-semibold">{d.fullName}</p>
                      <p className="text-[13px] text-[#4B1D7A]">{d.daysLate} days late · {d.notes}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <strong>{formatInr(d.amountInr)}</strong>
                      <button
                        type="button"
                        onClick={() => handleSettlePayment(d.paymentId)}
                        className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] !px-3.5 text-[13px]"
                      >
                        Mark paid
                      </button>
                    </div>
                  </div>
                ))}
                {data.overdueDues.length === 0 && <p>All dues settled.</p>}
              </div>
            </TintedPanel>
          </div>

          <TintedPanel title="Full payment log" bg="#FFFFFF" bordered>
            <div>
              {data.payments.map((p) => (
                <DataRow
                  key={p.id}
                  left={`${p.receiptNumber} · ${p.memberName} (${p.method}) · ${p.planName || "Plan"}`}
                  right={`${formatInr(p.amountInr)} · ${p.status.toUpperCase()} (${p.paidAt ? formatShortDate(p.paidAt) : formatShortDate(p.dueDate)})`}
                />
              ))}
            </div>
          </TintedPanel>
        </div>
      )}

      {activeTab === "hardware" && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-stretch gap-4">
            <TintedPanel title="Access rules & Face security" bg="#E7DBFF">
              <div className="flex flex-col gap-3">
                <label className="text-[14px] font-semibold">
                  Expired / frozen plan door rule
                  <select
                    value={settingsForm.accessRule}
                    onChange={(e) =>
                      setSettingsForm((s) => ({
                        ...s,
                        accessRule: e.target.value as "block_expired" | "warn_only" | "grace_3d",
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
                  >
                    <option value="block_expired">Block expired plans & alert front desk</option>
                    <option value="warn_only">Allow entry with front desk warning</option>
                    <option value="grace_3d">3-day grace window after expiry</option>
                  </select>
                </label>

                <label className="flex items-center gap-3 min-h-[44px] text-[14px] font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.faceLivenessRequired}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, faceLivenessRequired: e.target.checked }))
                    }
                    className="w-5 h-5 accent-[#24103F]"
                  />
                  Require liveness detection on Face Login & enrollment
                </label>

                <label className="text-[14px] font-semibold">
                  Face match confidence threshold ({settingsForm.faceMinConfidence})
                  <input
                    type="number"
                    step="0.02"
                    min="0.6"
                    max="0.98"
                    value={settingsForm.faceMinConfidence}
                    onChange={(e) =>
                      setSettingsForm((s) => ({
                        ...s,
                        faceMinConfidence: Number(e.target.value),
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
                  />
                </label>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => saveSettings()}
                  className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] self-start"
                >
                  Save rules
                </button>
              </div>
            </TintedPanel>

            <TintedPanel title="Connected NFC & Face hardware" bg="#D5F2E3">
              <div>
                {data.devices.map((dev) => (
                  <DataRow
                    key={dev.id}
                    left={`${dev.name} (${dev.deviceType}) · ${dev.location}`}
                    right={dev.isActive ? "Online" : "Disabled"}
                  />
                ))}
              </div>
              <form onSubmit={handleAddDevice} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                <input
                  required
                  aria-label="New reader name"
                  placeholder="Reader name"
                  value={devName}
                  onChange={(e) => setDevName(e.target.value)}
                  className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white"
                />
                <select
                  aria-label="Reader type"
                  value={devType}
                  onChange={(e) => setDevType(e.target.value as "network_reader" | "usb_hid" | "web_nfc" | "face_kiosk")}
                  className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white"
                >
                  <option value="network_reader">Network reader</option>
                  <option value="usb_hid">USB HID reader</option>
                  <option value="web_nfc">Web NFC tablet</option>
                  <option value="face_kiosk">Face kiosk</option>
                </select>
                <input
                  required
                  aria-label="Reader location"
                  placeholder="Location"
                  value={devLocation}
                  onChange={(e) => setDevLocation(e.target.value)}
                  className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white"
                />
                <button type="submit" disabled={busy} className="btn-pill border-2 border-[#24103F] sm:col-span-3 justify-self-start">
                  <Wifi className="w-4 h-4" aria-hidden="true" />
                  Add reader / kiosk
                </button>
              </form>
              {generatedKey && (
                <div className="rounded-[16px] bg-[#24103F] text-white p-3 text-[13px] font-semibold">
                  Network reader API key (copy now): <code>{generatedKey}</code>
                </div>
              )}
            </TintedPanel>
          </div>

          <TintedPanel title="NFC & Face enrollment directory" bg="#FFFFFF" bordered>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {data.hardwareUsers.map((u) => (
                <div key={u.id} className="rounded-[20px] bg-[#FAF8FF] border border-[#E7DBFF] p-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-extrabold">
                      {u.fullName}{" "}
                      <span className="text-[12px] uppercase text-[#4B1D7A]">({u.role})</span>
                    </p>
                    <p className="text-[13px] font-semibold text-[#4B1D7A]">
                      NFC: {u.nfcUid || "None"} · Face: {u.faceEnrolled ? "Encrypted & consented" : "Not enrolled"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setNfcModal({ open: true, userId: u.id, userName: u.fullName })}
                      className="btn-pill border-2 border-[#24103F] !px-3.5 text-[13px]"
                    >
                      <CreditCard className="w-4 h-4" aria-hidden="true" />
                      NFC
                    </button>
                    <button
                      type="button"
                      onClick={() => setFaceModal({ open: true, userId: u.id, userName: u.fullName })}
                      className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] !px-3.5 text-[13px]"
                    >
                      <ScanFace className="w-4 h-4" aria-hidden="true" />
                      Face
                    </button>
                    {u.faceEnrolled && (
                      <button
                        type="button"
                        aria-label={`Delete face data for ${u.fullName}`}
                        onClick={() => handleDeleteFace(u.id, u.fullName)}
                        className="btn-pill border-2 border-[#24103F] !px-3 text-[13px]"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </TintedPanel>
        </div>
      )}

      {activeTab === "settings" && (
        <TintedPanel title="Gym settings (syncs with landing page)" bg="#FFFFFF" bordered>
          <form onSubmit={saveSettings} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="text-[14px] font-semibold">
              Gym name
              <input
                value={settingsForm.gymName}
                onChange={(e) => setSettingsForm((s) => ({ ...s, gymName: e.target.value }))}
                className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
              />
            </label>
            <label className="text-[14px] font-semibold">
              Phone number
              <input
                value={settingsForm.phone}
                onChange={(e) => setSettingsForm((s) => ({ ...s, phone: e.target.value }))}
                className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
              />
            </label>
            <label className="text-[14px] font-semibold sm:col-span-2">
              Street address
              <input
                value={settingsForm.address}
                onChange={(e) => setSettingsForm((s) => ({ ...s, address: e.target.value }))}
                className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
              />
            </label>
            <label className="text-[14px] font-semibold">
              Monday to Saturday hours
              <input
                value={settingsForm.weekdayHours}
                onChange={(e) => setSettingsForm((s) => ({ ...s, weekdayHours: e.target.value }))}
                className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
              />
            </label>
            <label className="text-[14px] font-semibold">
              Sunday hours
              <input
                value={settingsForm.sundayHours}
                onChange={(e) => setSettingsForm((s) => ({ ...s, sundayHours: e.target.value }))}
                className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
              />
            </label>
            <label className="text-[14px] font-semibold">
              Free trial duration (days)
              <input
                type="number"
                min="1"
                max="14"
                value={settingsForm.trialDays}
                onChange={(e) => setSettingsForm((s) => ({ ...s, trialDays: Number(e.target.value) }))}
                className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
              />
            </label>
            <label className="text-[14px] font-semibold sm:col-span-2">
              Hero tagline
              <input
                value={settingsForm.tagline}
                onChange={(e) => setSettingsForm((s) => ({ ...s, tagline: e.target.value }))}
                className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#6b7194] px-3 bg-white"
              />
            </label>
            <div className="sm:col-span-2">
              <button type="submit" disabled={busy} className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]">
                <Save className="w-4 h-4" aria-hidden="true" />
                Save gym settings
              </button>
            </div>
          </form>
        </TintedPanel>
      )}

      <NfcModal
        open={nfcModal.open}
        mode="enroll"
        enrollTargetUserId={nfcModal.userId}
        enrollTargetName={nfcModal.userName}
        onClose={() => setNfcModal({ open: false })}
        onSuccess={async () => {
          setNfcModal({ open: false });
          setStatusMsg(`Assigned NFC card for ${nfcModal.userName}.`);
          await refresh();
        }}
      />

      <FaceModal
        open={faceModal.open}
        mode="enroll"
        enrollTargetUserId={faceModal.userId}
        enrollTargetName={faceModal.userName}
        onClose={() => setFaceModal({ open: false })}
        onSuccess={async () => {
          setFaceModal({ open: false });
          setStatusMsg(`Encrypted face profile saved for ${faceModal.userName}.`);
          await refresh();
        }}
      />
    </DashboardShell>
  );
}
