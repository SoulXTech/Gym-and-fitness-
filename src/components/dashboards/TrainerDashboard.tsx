"use client";

import React, { useState } from "react";
import { CalendarPlus, CheckCircle2, CreditCard, ScanFace } from "lucide-react";
import { DashboardShell, DashboardTab } from "@/components/DashboardShell";
import { FaceModal } from "@/components/FaceModal";
import { NfcModal } from "@/components/NfcModal";
import type { TrainerOverviewData } from "@/lib/queries/trainer";
import {
  DataRow,
  formatShortDate,
  formatTimeOnly,
  formatWeekdayShortDate,
  StatCard,
  TintedPanel,
} from "./ui";

const TABS: DashboardTab[] = [
  { id: "members", label: "My members" },
  { id: "schedule", label: "Schedule" },
  { id: "sessions", label: "Sessions" },
  { id: "clock", label: "Clock in or out" },
];

export function TrainerDashboard({ initialData }: { initialData: TrainerOverviewData }) {
  const [data, setData] = useState<TrainerOverviewData>(initialData);
  const [activeTab, setActiveTab] = useState("members");
  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    initialData.assignedMembers[0]?.userId || ""
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Add session state
  const [showAddSession, setShowAddSession] = useState(false);
  const [newMemberId, setNewMemberId] = useState(
    initialData.assignedMembers[0]?.userId || ""
  );
  const [newDateTime, setNewDateTime] = useState(
    () => initialData.sessions[0]?.scheduledFor.slice(0, 16) || "2026-12-22T09:00"
  );
  const [newTitle, setNewTitle] = useState("Strength & Conditioning");
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});

  // Clock modal state
  const [faceOpen, setFaceOpen] = useState(false);
  const [nfcOpen, setNfcOpen] = useState(false);

  async function refresh() {
    const res = await fetch("/api/trainer/overview");
    if (res.ok) {
      setData(await res.json());
    }
  }

  async function updateSessionStatus(
    sessionId: string,
    status: "done" | "missed" | "cancelled",
    notes?: string
  ) {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/trainer/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, workoutNotes: notes }),
      });
      if (res.ok) {
        setStatusMsg(`Session marked ${status}.`);
        await refresh();
      } else {
        const d = await res.json();
        setStatusMsg(d.error || "Could not update session.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function createSession(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/trainer/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: newMemberId,
          scheduledFor: new Date(newDateTime).toISOString(),
          title: newTitle,
        }),
      });
      if (res.ok) {
        setShowAddSession(false);
        setStatusMsg("New training session scheduled.");
        await refresh();
      } else {
        const d = await res.json();
        setStatusMsg(d.error || "Failed to add session.");
      }
    } finally {
      setBusy(false);
    }
  }

  const selectedMember =
    data.assignedMembers.find((m) => m.userId === selectedMemberId) ??
    data.assignedMembers[0] ??
    null;

  const nextUpcomingSession = data.sessions.find((s) => s.status === "upcoming");

  return (
    <DashboardShell
      tabs={TABS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      bannerTitle="Your training day"
      bannerSubtitle={
        data.trainer.specialty
          ? `${data.trainer.specialty}${data.trainer.shiftLabel ? ` · ${data.trainer.shiftLabel}` : ""}`
          : undefined
      }
      userName={data.trainer.fullName}
      userRoleLabel="Trainer"
    >
      <div className="flex flex-wrap gap-4">
        <StatCard
          label="Assigned members"
          value={data.stats.assignedMembersCount}
          bg="#FF7A2F"
        />
        <StatCard
          label="Sessions today"
          value={data.stats.sessionsTodayCount}
          bg="#E7DBFF"
        />
        <StatCard
          label="Clocked in"
          value={
            data.trainer.onShift && data.trainer.clockedInAt
              ? formatTimeOnly(data.trainer.clockedInAt)
              : "Off shift"
          }
          bg="#9BE8C4"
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

      {activeTab === "members" && (
        <div className="flex flex-wrap items-stretch gap-4">
          <TintedPanel title="Schedule" bg="#FFD9C2">
            <div>
              {data.sessions.slice(0, 5).map((s) => (
                <DataRow
                  key={s.id}
                  left={`${formatTimeOnly(s.scheduledFor)}, ${s.memberName}`}
                  right={s.status.charAt(0).toUpperCase() + s.status.slice(1)}
                />
              ))}
              {data.sessions.length === 0 && <p>No sessions scheduled yet.</p>}
            </div>
            <div className="flex flex-wrap gap-2 mt-auto pt-2">
              {nextUpcomingSession && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => updateSessionStatus(nextUpcomingSession.id, "done")}
                  className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  Mark session done
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddSession((prev) => !prev)}
                className="btn-pill border-2 border-[#24103F] text-[#24103F]"
              >
                <CalendarPlus className="w-4 h-4" aria-hidden="true" />
                Add session
              </button>
            </div>
          </TintedPanel>

          <TintedPanel
            title={selectedMember ? selectedMember.fullName : "Assigned member"}
            bg="#E7DBFF"
          >
            {selectedMember ? (
              <>
                <div>
                  <DataRow left="Goal" right={selectedMember.goal} />
                  <DataRow left="Age" right={selectedMember.age ?? "—"} />
                  <DataRow
                    left="Visits this month"
                    right={selectedMember.visitsThisMonth}
                  />
                  <DataRow
                    left="Last visit"
                    right={
                      selectedMember.lastVisitAt
                        ? formatWeekdayShortDate(selectedMember.lastVisitAt)
                        : "None"
                    }
                  />
                  <DataRow
                    left="PT sessions left"
                    right={`${selectedMember.ptSessionsLeft} of ${selectedMember.ptSessionsTotal}`}
                  />
                </div>
                <div className="flex flex-wrap gap-2 mt-auto pt-2">
                  {data.assignedMembers.map((m) => (
                    <button
                      key={m.userId}
                      type="button"
                      onClick={() => setSelectedMemberId(m.userId)}
                      className={`btn-pill !px-3.5 text-[14px] ${
                        m.userId === selectedMember.userId
                          ? "bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
                          : "border-2 border-[#24103F] bg-white text-[#24103F]"
                      }`}
                    >
                      {m.fullName}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p>No assigned members yet.</p>
            )}
          </TintedPanel>

          <TintedPanel title="Attendance clock" bg="#D5F2E3">
            <div>
              <DataRow
                left="Today"
                right={data.trainer.onShift ? "On shift" : "Off shift"}
              />
              {data.trainer.clockedInAt && (
                <DataRow
                  left="Since"
                  right={formatTimeOnly(data.trainer.clockedInAt)}
                />
              )}
            </div>
            <div className="flex flex-wrap gap-2 mt-auto pt-2">
              <button
                type="button"
                onClick={() => setFaceOpen(true)}
                className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
              >
                <ScanFace className="w-4 h-4" aria-hidden="true" />
                {data.trainer.onShift ? "Face clock out" : "Face clock in"}
              </button>
              <button
                type="button"
                onClick={() => setNfcOpen(true)}
                className="btn-pill border-2 border-[#24103F] text-[#24103F]"
              >
                <CreditCard className="w-4 h-4" aria-hidden="true" />
                {data.trainer.onShift ? "NFC clock out" : "NFC clock in"}
              </button>
            </div>
          </TintedPanel>
        </div>
      )}

      {(showAddSession || activeTab === "schedule") && (
        <TintedPanel title="Schedule a training session" bg="#FFFFFF" bordered>
          <form onSubmit={createSession} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="flex flex-col gap-1">
              <label htmlFor="sess-member" className="font-semibold text-[14px]">
                Member
              </label>
              <select
                id="sess-member"
                value={newMemberId}
                onChange={(e) => setNewMemberId(e.target.value)}
                className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white"
              >
                {data.assignedMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="sess-dt" className="font-semibold text-[14px]">
                Date & time
              </label>
              <input
                id="sess-dt"
                type="datetime-local"
                required
                value={newDateTime}
                onChange={(e) => setNewDateTime(e.target.value)}
                className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="sess-title" className="font-semibold text-[14px]">
                Session focus
              </label>
              <input
                id="sess-title"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="min-h-[44px] rounded-[12px] border border-[#6b7194] px-3 bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] sm:col-span-3 justify-self-start"
            >
              Add session to schedule
            </button>
          </form>
        </TintedPanel>
      )}

      {(activeTab === "schedule" || activeTab === "sessions") && (
        <TintedPanel title="Session tracking" bg="#FFD9C2">
          <div className="flex flex-col gap-3">
            {data.sessions.map((s) => (
              <div
                key={s.id}
                className="rounded-[20px] bg-white p-4 flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-extrabold text-[16px]">
                      {s.memberName} — {s.title}
                    </p>
                    <p className="text-[14px] text-[#4B1D7A] font-semibold">
                      {formatWeekdayShortDate(s.scheduledFor)} at {formatTimeOnly(s.scheduledFor)} · Status:{" "}
                      <span className="uppercase">{s.status}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        updateSessionStatus(s.id, "done", notesDraft[s.id] ?? s.workoutNotes ?? undefined)
                      }
                      className="btn-pill bg-[#9BE8C4] border-2 border-[#24103F] text-[#24103F] !px-4 text-[14px]"
                    >
                      Mark done
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => updateSessionStatus(s.id, "missed")}
                      className="btn-pill border-2 border-[#24103F] text-[#24103F] !px-4 text-[14px]"
                    >
                      Missed
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <input
                    type="text"
                    aria-label={`Workout notes for ${s.memberName}`}
                    value={notesDraft[s.id] ?? s.workoutNotes ?? ""}
                    onChange={(e) =>
                      setNotesDraft((prev) => ({ ...prev, [s.id]: e.target.value }))
                    }
                    placeholder="Add sets, weights, or form notes..."
                    className="min-h-[44px] flex-1 rounded-[12px] border border-[#6b7194] px-3 bg-[#FAF8FF]"
                  />
                </div>
              </div>
            ))}
          </div>
        </TintedPanel>
      )}

      {activeTab === "sessions" && (
        <TintedPanel title="All assigned members" bg="#E7DBFF">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.assignedMembers.map((m) => (
              <div key={m.userId} className="rounded-[20px] bg-white p-4">
                <p className="font-extrabold text-[18px]">{m.fullName}</p>
                <DataRow left="Goal" right={m.goal} />
                <DataRow left="Plan expires" right={formatShortDate(m.expiresAt)} />
                <DataRow left="Visits this month" right={m.visitsThisMonth} />
                <DataRow
                  left="PT sessions left"
                  right={`${m.ptSessionsLeft} of ${m.ptSessionsTotal}`}
                />
              </div>
            ))}
          </div>
        </TintedPanel>
      )}

      {activeTab === "clock" && (
        <div className="flex flex-wrap gap-4">
          <TintedPanel title="Clock in or out" bg="#D5F2E3">
            <p className="font-semibold">
              Current status:{" "}
              <strong>{data.trainer.onShift ? "On shift" : "Off shift"}</strong>
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setFaceOpen(true)}
                className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
              >
                <ScanFace className="w-4 h-4" aria-hidden="true" />
                {data.trainer.onShift ? "Face clock out" : "Face clock in"}
              </button>
              <button
                type="button"
                onClick={() => setNfcOpen(true)}
                className="btn-pill border-2 border-[#24103F] text-[#24103F]"
              >
                <CreditCard className="w-4 h-4" aria-hidden="true" />
                {data.trainer.onShift ? "NFC clock out" : "NFC clock in"}
              </button>
            </div>
          </TintedPanel>

          <TintedPanel title="Recent shift clock log" bg="#FFFFFF" bordered>
            <div>
              {data.clockLogs.map((log) => (
                <DataRow
                  key={log.id}
                  left={`${formatWeekdayShortDate(log.recordedAt)} · ${formatTimeOnly(log.recordedAt)}`}
                  right={`${log.direction.toUpperCase()} (${log.method.toUpperCase()})`}
                />
              ))}
            </div>
          </TintedPanel>
        </div>
      )}

      <FaceModal
        open={faceOpen}
        mode="clock"
        clockDirection={data.trainer.onShift ? "out" : "in"}
        onClose={() => setFaceOpen(false)}
        onSuccess={async (payload) => {
          setFaceOpen(false);
          setStatusMsg(payload.attendance?.message || "Shift clock updated.");
          await refresh();
        }}
      />

      <NfcModal
        open={nfcOpen}
        mode="clock"
        clockDirection={data.trainer.onShift ? "out" : "in"}
        onClose={() => setNfcOpen(false)}
        onSuccess={async (payload) => {
          setNfcOpen(false);
          setStatusMsg(payload.attendance?.message || "Shift clock updated.");
          await refresh();
        }}
      />
    </DashboardShell>
  );
}
