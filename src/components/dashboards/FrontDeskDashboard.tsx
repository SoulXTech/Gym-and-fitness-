"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CreditCard,
  LogIn,
  LogOut,
  Plus,
  ScanFace,
  Snowflake,
  Trash2,
  UserPlus,
} from "lucide-react";
import { DashboardShell, DashboardTab } from "@/components/DashboardShell";
import { FaceModal } from "@/components/FaceModal";
import { NfcModal } from "@/components/NfcModal";
import type { SessionUser } from "@/lib/auth/session";
import type { FrontDeskOverviewData } from "@/lib/queries/front-desk";
import {
  DataRow,
  formatInr,
  formatShortDate,
  formatTimeOnly,
  StatCard,
  TintedPanel,
} from "./ui";

const TABS: DashboardTab[] = [
  { id: "live", label: "Live check-ins" },
  { id: "members", label: "Members" },
  { id: "payments", label: "Payments" },
  { id: "inquiries", label: "Inquiries and trials" },
];

export function FrontDeskDashboard({
  user,
  initialData,
}: {
  user: SessionUser;
  initialData: FrontDeskOverviewData;
}) {
  const [data, setData] = useState<FrontDeskOverviewData>(initialData);
  const [activeTab, setActiveTab] = useState("live");
  const [search, setSearch] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Registration form
  const [showRegister, setShowRegister] = useState(false);
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regGoal, setRegGoal] = useState("Strength");
  const [regAge, setRegAge] = useState("28");
  const [regPlanId, setRegPlanId] = useState<number>(initialData.plans[0]?.id ?? 1);
  const [regTrainerId, setRegTrainerId] = useState<string>(
    initialData.trainers[0]?.id ?? ""
  );
  const [regPayMethod, setRegPayMethod] = useState<"UPI" | "Cash" | "Card">("UPI");
  const [regNfcUid, setRegNfcUid] = useState("");

  // Quick desk check-in member selector
  const [checkInMemberId, setCheckInMemberId] = useState<string>(
    initialData.members[0]?.userId ?? ""
  );

  // Payment form
  const [payMemberId, setPayMemberId] = useState<string>(
    initialData.members[0]?.userId ?? ""
  );
  const [payAmount, setPayAmount] = useState("1200");
  const [payMethod, setPayMethod] = useState<"UPI" | "Cash" | "Card">("UPI");
  const [payNotes, setPayNotes] = useState("Floor plan payment");

  // Walk-in / trial form
  const [inqName, setInqName] = useState("");
  const [inqPhone, setInqPhone] = useState("");
  const [inqNotes, setInqNotes] = useState("");
  const [inqTrial, setInqTrial] = useState(true);

  // Hardware modals
  const [nfcModal, setNfcModal] = useState<{
    open: boolean;
    mode: "clock" | "enroll";
    userId?: string;
    userName?: string;
  }>({ open: false, mode: "clock" });

  const [faceModal, setFaceModal] = useState<{
    open: boolean;
    mode: "clock" | "enroll";
    userId?: string;
    userName?: string;
  }>({ open: false, mode: "clock" });

  async function refresh() {
    const res = await fetch("/api/front-desk/overview");
    if (res.ok) {
      setData(await res.json());
    }
  }

  function clearBanners() {
    setStatusMsg(null);
    setErrorMsg(null);
  }

  async function handleDeskCheckIn(memberId: string, direction: "in" | "out", overrideAccess = false) {
    clearBanners();
    setBusy(true);
    try {
      const res = await fetch("/api/front-desk/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: memberId, direction, overrideAccess }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.attendance?.message || body.error || "Entry denied.");
      } else {
        setStatusMsg(body.attendance?.message || "Attendance recorded.");
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRenew(memberId: string, planId?: number | null) {
    clearBanners();
    setBusy(true);
    try {
      const res = await fetch(`/api/front-desk/members/${memberId}/renew`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: planId ?? data.plans[0]?.id,
          method: "UPI",
          recordPayment: true,
        }),
      });
      const body = await res.json();
      if (res.ok) {
        setStatusMsg(`Renewed ${body.planName} plan until ${formatShortDate(body.newExpiry)}.`);
        await refresh();
      } else {
        setErrorMsg(body.error || "Could not renew member.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleFreezeToggle(memberId: string, currentStatus: string) {
    clearBanners();
    setBusy(true);
    try {
      const action = currentStatus === "frozen" ? "unfreeze" : "freeze";
      const res = await fetch(`/api/front-desk/members/${memberId}/freeze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, days: 14 }),
      });
      const body = await res.json();
      if (res.ok) {
        setStatusMsg(
          action === "freeze"
            ? "Membership frozen for 14 days and expiry extended."
            : "Membership unfrozen and active."
        );
        await refresh();
      } else {
        setErrorMsg(body.error || "Could not update freeze status.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveAlert(alertId: string) {
    clearBanners();
    const res = await fetch(`/api/front-desk/alerts/${alertId}/resolve`, {
      method: "POST",
    });
    if (res.ok) {
      setStatusMsg("Alert resolved.");
      await refresh();
    }
  }

  async function handleRegisterMember(e: React.FormEvent) {
    e.preventDefault();
    clearBanners();
    setBusy(true);
    try {
      const res = await fetch("/api/front-desk/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: regName,
          phone: regPhone,
          email: regEmail,
          goal: regGoal,
          age: Number(regAge) || undefined,
          planId: regPlanId,
          trainerId: regTrainerId || undefined,
          paymentMethod: regPayMethod,
          nfcUid: regNfcUid,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Registration failed.");
      } else {
        setStatusMsg(`Registered ${regName} successfully.`);
        setRegName("");
        setRegPhone("");
        setRegEmail("");
        setRegNfcUid("");
        setShowRegister(false);
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    clearBanners();
    setBusy(true);
    try {
      const res = await fetch("/api/front-desk/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: payMemberId,
          amountInr: Number(payAmount),
          method: payMethod,
          status: "paid",
          notes: payNotes,
        }),
      });
      const body = await res.json();
      if (res.ok) {
        setStatusMsg(`Logged payment (${body.receiptNumber}).`);
        await refresh();
      } else {
        setErrorMsg(body.error || "Could not log payment.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSettleDue(paymentId: string) {
    clearBanners();
    setBusy(true);
    try {
      const res = await fetch("/api/front-desk/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId, method: "UPI" }),
      });
      if (res.ok) {
        setStatusMsg("Overdue payment marked paid.");
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteFace(userId: string, fullName: string) {
    clearBanners();
    const res = await fetch(`/api/hardware/face/profile?userId=${encodeURIComponent(userId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setStatusMsg(`Deleted face profile for ${fullName}.`);
      await refresh();
    }
  }

  async function handleAddWalkIn(e: React.FormEvent) {
    e.preventDefault();
    clearBanners();
    setBusy(true);
    try {
      const res = await fetch("/api/front-desk/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: inqName,
          phone: inqPhone,
          notes: inqNotes,
          issueTrialPass: inqTrial,
        }),
      });
      const body = await res.json();
      if (res.ok) {
        setStatusMsg(
          body.trial_pass_code
            ? `Issued trial pass ${body.trial_pass_code} for ${inqName}.`
            : `Added inquiry for ${inqName}.`
        );
        setInqName("");
        setInqPhone("");
        setInqNotes("");
        await refresh();
      } else {
        setErrorMsg(body.error || "Could not add walk-in.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleInquiryAction(id: string, action: "issue_trial" | "advance_day") {
    clearBanners();
    const res = await fetch(`/api/front-desk/inquiries/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      setStatusMsg("Trial / inquiry updated.");
      await refresh();
    }
  }

  const filteredMembers = data.members.filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.fullName.toLowerCase().includes(q) ||
      m.phone.includes(q) ||
      (m.nfcUid || "").toLowerCase().includes(q)
    );
  });

  const primaryAlert = data.alerts[0];

  return (
    <DashboardShell
      tabs={TABS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      bannerTitle="Front desk"
      userName={user.fullName}
      userRoleLabel="Front Desk"
    >
      <div className="flex flex-wrap gap-4">
        <StatCard label="Inside now" value={data.stats.insideNow} bg="#FF7A2F" />
        <StatCard
          label="Expired-plan alerts"
          value={data.stats.expiredAlertsCount}
          bg="#E7DBFF"
        />
        <StatCard
          label="Trial passes active"
          value={data.stats.trialPassesActive}
          bg="#9BE8C4"
        />
      </div>

      {primaryAlert && (
        <div
          role="alert"
          className="rounded-[24px] bg-[#24103F] border-[3px] border-[#FF7A2F] text-white p-5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#FF7A2F] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <strong>{primaryAlert.message}</strong>
              {data.alerts.length > 1 && (
                <p className="text-[13px] text-[#E7DBFF] mt-0.5">
                  +{data.alerts.length - 1} more open alert(s)
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {user.permissions.can_freeze_renew && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRenew(primaryAlert.userId)}
                className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] !px-4 text-[14px]"
              >
                Renew now
              </button>
            )}
            <button
              type="button"
              onClick={() => handleResolveAlert(primaryAlert.id)}
              className="btn-pill border-2 border-white/50 text-white !px-4 text-[14px]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className="rounded-[20px] bg-[#D5F2E3] border-2 border-[#24103F] px-5 py-3 font-semibold"
        >
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-[20px] bg-[#24103F] border-2 border-[#FF7A2F] text-white px-5 py-3 font-semibold"
        >
          {errorMsg}
        </div>
      )}

      {activeTab === "live" && (
        <div className="flex flex-wrap items-stretch gap-4">
          <TintedPanel title="Live in and out" bg="#FFD9C2">
            <div>
              {data.liveFeed.slice(0, 6).map((item) => (
                <DataRow
                  key={item.id}
                  left={`${item.userName}, ${item.method.toUpperCase()}`}
                  right={
                    item.direction === "denied"
                      ? `Blocked (${item.denialReason || "expired"})`
                      : `${item.direction === "in" ? "In" : "Out"} ${formatTimeOnly(item.recordedAt)}`
                  }
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-2 mt-auto pt-2 items-center">
              <select
                aria-label="Select member for desk check-in"
                value={checkInMemberId}
                onChange={(e) => setCheckInMemberId(e.target.value)}
                className="min-h-[44px] flex-1 min-w-[160px] rounded-[12px] border border-[#24103F] px-3 bg-white text-[14px]"
              >
                {data.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName} ({m.status})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDeskCheckIn(checkInMemberId, "in")}
                className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] !px-4 text-[14px]"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                In
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDeskCheckIn(checkInMemberId, "out")}
                className="btn-pill border-2 border-[#24103F] text-[#24103F] !px-4 text-[14px]"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Out
              </button>
            </div>
          </TintedPanel>

          <TintedPanel title="Member actions" bg="#E7DBFF">
            <div>
              <DataRow left="New member" right="Profile, NFC, face" />
              <DataRow left="Existing member" right="Plan and payment" />
            </div>
            <div className="flex flex-wrap gap-2 mt-auto pt-2">
              {user.permissions.can_register_members && (
                <button
                  type="button"
                  onClick={() => {
                    setShowRegister(true);
                    setActiveTab("members");
                  }}
                  className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                >
                  Register
                </button>
              )}
              {user.permissions.can_enroll_hardware && (
                <button
                  type="button"
                  onClick={() => setNfcModal({ open: true, mode: "clock" })}
                  className="btn-pill border-2 border-[#24103F]"
                >
                  Tap NFC reader
                </button>
              )}
              <button
                type="button"
                onClick={() => setFaceModal({ open: true, mode: "clock" })}
                className="btn-pill border-2 border-[#24103F]"
              >
                Face kiosk
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("members")}
                className="btn-pill border-2 border-[#24103F]"
              >
                Renew / Freeze
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("payments")}
                className="btn-pill border-2 border-[#24103F]"
              >
                Log payment
              </button>
            </div>
          </TintedPanel>

          <TintedPanel title="Walk-ins" bg="#D5F2E3">
            <div>
              {data.inquiries.slice(0, 4).map((inq) => (
                <DataRow
                  key={inq.id}
                  left={inq.name}
                  right={
                    inq.trialPassCode
                      ? `Trial, day ${inq.trialDay || 1} of 3`
                      : inq.notes || inq.interest
                  }
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-2 mt-auto pt-2">
              <button
                type="button"
                onClick={() => {
                  setInqTrial(false);
                  setActiveTab("inquiries");
                }}
                className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
              >
                Add inquiry
              </button>
              <button
                type="button"
                onClick={() => {
                  setInqTrial(true);
                  setActiveTab("inquiries");
                }}
                className="btn-pill border-2 border-[#24103F]"
              >
                Issue trial pass
              </button>
            </div>
          </TintedPanel>
        </div>
      )}

      {activeTab === "members" && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              aria-label="Search members by name, phone, or NFC card"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member name, phone, or NFC UID..."
              className="min-h-[44px] flex-1 min-w-[220px] rounded-[14px] border-2 border-[#E7DBFF] px-4 bg-white"
            />
            {user.permissions.can_register_members && (
              <button
                type="button"
                onClick={() => setShowRegister((v) => !v)}
                className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                {showRegister ? "Hide registration" : "Register new member"}
              </button>
            )}
          </div>

          {showRegister && user.permissions.can_register_members && (
            <TintedPanel title="Register new member" bg="#E7DBFF">
              <form onSubmit={handleRegisterMember} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="reg-name" className="text-[14px] font-semibold">Full name</label>
                  <input id="reg-name" required value={regName} onChange={(e) => setRegName(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="reg-phone" className="text-[14px] font-semibold">Phone</label>
                  <input id="reg-phone" type="tel" required value={regPhone} onChange={(e) => setRegPhone(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="reg-email" className="text-[14px] font-semibold">Email (optional)</label>
                  <input id="reg-email" type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="reg-plan" className="text-[14px] font-semibold">Plan</label>
                  <select id="reg-plan" value={regPlanId} onChange={(e) => setRegPlanId(Number(e.target.value))} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white">
                    {data.plans.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({formatInr(p.priceInr)})</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="reg-trainer" className="text-[14px] font-semibold">Assigned trainer</label>
                  <select id="reg-trainer" value={regTrainerId} onChange={(e) => setRegTrainerId(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white">
                    <option value="">None</option>
                    {data.trainers.map((t) => (
                      <option key={t.id} value={t.id}>{t.fullName}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="reg-pay" className="text-[14px] font-semibold">Payment method</label>
                  <select id="reg-pay" value={regPayMethod} onChange={(e) => setRegPayMethod(e.target.value as "UPI" | "Cash" | "Card")} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white">
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="reg-goal" className="text-[14px] font-semibold">Goal</label>
                  <input id="reg-goal" value={regGoal} onChange={(e) => setRegGoal(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="reg-age" className="text-[14px] font-semibold">Age</label>
                  <input id="reg-age" type="number" value={regAge} onChange={(e) => setRegAge(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="reg-nfc" className="text-[14px] font-semibold">NFC card UID (optional)</label>
                  <input id="reg-nfc" value={regNfcUid} onChange={(e) => setRegNfcUid(e.target.value)} placeholder="NFC-MEM-1020" className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <div className="sm:col-span-3 pt-1">
                  <button type="submit" disabled={busy} className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]">
                    Save & activate member
                  </button>
                </div>
              </form>
            </TintedPanel>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredMembers.map((m) => (
              <section
                key={m.userId}
                className="rounded-[24px] bg-white border-2 border-[#E7DBFF] p-5 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[20px] font-extrabold">{m.fullName}</h3>
                    <p className="text-[14px] text-[#4B1D7A] font-semibold">
                      {m.phone} · {m.planName || "No plan"} · {m.goal}
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-[13px] font-extrabold uppercase ${
                      m.status === "active"
                        ? "bg-[#9BE8C4] text-[#24103F]"
                        : m.status === "frozen"
                          ? "bg-[#E7DBFF] text-[#24103F]"
                          : "bg-[#24103F] text-[#FF7A2F]"
                    }`}
                  >
                    {m.status}
                  </span>
                </div>

                <div>
                  <DataRow left="Expires" right={formatShortDate(m.expiresAt)} />
                  <DataRow left="NFC tag" right={m.nfcUid || "Not assigned"} />
                  <DataRow left="Face profile" right={m.faceEnrolled ? "Enrolled" : "Not enrolled"} />
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDeskCheckIn(m.userId, m.insideNow ? "out" : "in")}
                    className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] !px-3.5 text-[14px]"
                  >
                    {m.insideNow ? "Check out" : "Check in"}
                  </button>
                  {user.permissions.can_freeze_renew && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRenew(m.userId, m.planId)}
                        className="btn-pill border-2 border-[#24103F] !px-3.5 text-[14px]"
                      >
                        Renew
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleFreezeToggle(m.userId, m.status)}
                        className="btn-pill border-2 border-[#24103F] !px-3.5 text-[14px]"
                      >
                        <Snowflake className="w-4 h-4" aria-hidden="true" />
                        {m.status === "frozen" ? "Unfreeze" : "Freeze 14d"}
                      </button>
                    </>
                  )}
                  {user.permissions.can_enroll_hardware && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setNfcModal({
                            open: true,
                            mode: "enroll",
                            userId: m.userId,
                            userName: m.fullName,
                          })
                        }
                        className="btn-pill border-2 border-[#24103F] !px-3.5 text-[14px]"
                      >
                        <CreditCard className="w-4 h-4" aria-hidden="true" />
                        NFC
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFaceModal({
                            open: true,
                            mode: "enroll",
                            userId: m.userId,
                            userName: m.fullName,
                          })
                        }
                        className="btn-pill border-2 border-[#24103F] !px-3.5 text-[14px]"
                      >
                        <ScanFace className="w-4 h-4" aria-hidden="true" />
                        Face
                      </button>
                      {m.faceEnrolled && (
                        <button
                          type="button"
                          onClick={() => handleDeleteFace(m.userId, m.fullName)}
                          className="btn-pill border-2 border-[#24103F] !px-3.5 text-[14px]"
                          aria-label={`Delete face data for ${m.fullName}`}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      {activeTab === "payments" && (
        <div className="flex flex-wrap items-stretch gap-4">
          {user.permissions.can_log_payments && (
            <TintedPanel title="Log payment" bg="#FFD9C2">
              <form onSubmit={handleRecordPayment} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="pay-member" className="text-[14px] font-semibold">Member</label>
                  <select id="pay-member" value={payMemberId} onChange={(e) => setPayMemberId(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white">
                    {data.members.map((m) => (
                      <option key={m.userId} value={m.userId}>{m.fullName}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="pay-amt" className="text-[14px] font-semibold">Amount (₹)</label>
                  <input id="pay-amt" type="number" min="1" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="pay-method" className="text-[14px] font-semibold">Method</label>
                  <select id="pay-method" value={payMethod} onChange={(e) => setPayMethod(e.target.value as "UPI" | "Cash" | "Card")} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white">
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="pay-notes" className="text-[14px] font-semibold">Notes</label>
                  <input id="pay-notes" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <button type="submit" disabled={busy} className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] self-start">
                  Record paid receipt
                </button>
              </form>
            </TintedPanel>
          )}

          <TintedPanel title="Recent payments and dues" bg="#FFFFFF" bordered>
            <div>
              {data.payments.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#24103F]/15 py-2.5 last:border-b-0">
                  <div>
                    <p className="font-semibold">
                      {p.memberName} · {p.method} ({p.receiptNumber})
                    </p>
                    <p className="text-[13px] text-[#4B1D7A]">
                      {p.status === "paid" ? formatShortDate(p.paidAt) : `Due ${formatShortDate(p.dueDate)}`} · {p.notes}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <strong>{formatInr(p.amountInr)} {p.status}</strong>
                    {p.status === "due" && user.permissions.can_log_payments && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSettleDue(p.id)}
                        className="btn-pill bg-[#9BE8C4] border-2 border-[#24103F] !px-3 text-[13px]"
                      >
                        Mark paid
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </TintedPanel>
        </div>
      )}

      {activeTab === "inquiries" && (
        <div className="flex flex-wrap items-stretch gap-4">
          {user.permissions.can_manage_trials && (
            <TintedPanel title="Add walk-in or trial pass" bg="#D5F2E3">
              <form onSubmit={handleAddWalkIn} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="walk-name" className="text-[14px] font-semibold">Visitor name</label>
                  <input id="walk-name" required value={inqName} onChange={(e) => setInqName(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="walk-phone" className="text-[14px] font-semibold">Phone</label>
                  <input id="walk-phone" type="tel" required value={inqPhone} onChange={(e) => setInqPhone(e.target.value)} className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="walk-notes" className="text-[14px] font-semibold">Notes</label>
                  <input id="walk-notes" value={inqNotes} onChange={(e) => setInqNotes(e.target.value)} placeholder="Evening strength floor tour" className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white" />
                </div>
                <label className="flex items-center gap-3 min-h-[44px] font-semibold text-[14px] cursor-pointer">
                  <input type="checkbox" checked={inqTrial} onChange={(e) => setInqTrial(e.target.checked)} className="w-5 h-5 accent-[#24103F]" />
                  Issue 3-day trial pass immediately
                </label>
                <button type="submit" disabled={busy} className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] self-start">
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  {inqTrial ? "Issue trial pass" : "Save inquiry"}
                </button>
              </form>
            </TintedPanel>
          )}

          <TintedPanel title="Inquiries & active trial passes" bg="#FFFFFF" bordered>
            <div className="flex flex-col gap-3">
              {data.inquiries.map((inq) => (
                <div key={inq.id} className="rounded-[20px] bg-[#FAF8FF] border border-[#E7DBFF] p-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-extrabold">
                      {inq.name} · {inq.phone}
                    </p>
                    <p className="text-[14px] text-[#4B1D7A] font-semibold">
                      {inq.source.replace("_", "-")} · {inq.interest} ·{" "}
                      {inq.trialPassCode
                        ? `${inq.trialPassCode} (Day ${inq.trialDay} of 3)`
                        : inq.status}
                    </p>
                  </div>
                  {user.permissions.can_manage_trials && (
                    <div className="flex flex-wrap gap-2">
                      {!inq.trialPassCode && (
                        <button
                          type="button"
                          onClick={() => handleInquiryAction(inq.id, "issue_trial")}
                          className="btn-pill bg-[#9BE8C4] border-2 border-[#24103F] !px-3.5 text-[13px]"
                        >
                          Issue trial
                        </button>
                      )}
                      {inq.trialPassCode && inq.trialDay < 3 && (
                        <button
                          type="button"
                          onClick={() => handleInquiryAction(inq.id, "advance_day")}
                          className="btn-pill border-2 border-[#24103F] !px-3.5 text-[13px]"
                        >
                          Log visit day
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </TintedPanel>
        </div>
      )}

      <NfcModal
        open={nfcModal.open}
        mode={nfcModal.mode}
        enrollTargetUserId={nfcModal.userId}
        enrollTargetName={nfcModal.userName}
        onClose={() => setNfcModal({ open: false, mode: "clock" })}
        onSuccess={async (payload) => {
          setNfcModal({ open: false, mode: "clock" });
          setStatusMsg(
            payload.attendance?.message ||
              `NFC card enrolled for ${nfcModal.userName}.`
          );
          await refresh();
        }}
      />

      <FaceModal
        open={faceModal.open}
        mode={faceModal.mode}
        enrollTargetUserId={faceModal.userId}
        enrollTargetName={faceModal.userName}
        onClose={() => setFaceModal({ open: false, mode: "clock" })}
        onSuccess={async (payload) => {
          setFaceModal({ open: false, mode: "clock" });
          setStatusMsg(
            payload.attendance?.message ||
              `Face profile enrolled for ${faceModal.userName}.`
          );
          await refresh();
        }}
      />
    </DashboardShell>
  );
}
