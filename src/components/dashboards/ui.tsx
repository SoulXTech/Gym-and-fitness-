import React from "react";

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function formatCompactInr(amount: number): string {
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(1)}L`;
  }
  return formatInr(amount);
}

export function formatShortDate(isoDateOrTimestamp: string | null): string {
  if (!isoDateOrTimestamp) return "—";
  const normalized = isoDateOrTimestamp.length === 10 ? isoDateOrTimestamp + "T00:00:00" : isoDateOrTimestamp;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return isoDateOrTimestamp;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatWeekdayShortDate(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp;
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function formatTimeOnly(isoTimestamp: string | null): string {
  if (!isoTimestamp) return "—";
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp;
  return d
    .toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .toLowerCase();
}

export function StatCard({
  label,
  value,
  bg,
}: {
  label: string;
  value: string | number;
  bg: "#FF7A2F" | "#E7DBFF" | "#9BE8C4" | "#FFD9C2";
}) {
  return (
    <div
      className="rounded-[24px] p-5 text-[#24103F] flex-1 basis-[42%] sm:basis-[180px] min-w-[140px]"
      style={{ backgroundColor: bg }}
    >
      <p className="text-[15px] font-semibold leading-snug">{label}</p>
      <p className="font-extrabold text-[26px] sm:text-[42px] tracking-[-0.04em] leading-[1.08] mt-1">
        {value}
      </p>
    </div>
  );
}

export function TintedPanel({
  title,
  bg = "#FFFFFF",
  bordered = false,
  className = "",
  children,
}: {
  title: string;
  bg?: "#FFD9C2" | "#E7DBFF" | "#D5F2E3" | "#FFFFFF" | "#9BE8C4";
  bordered?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`rounded-[24px] p-5 sm:p-6 text-[#24103F] flex flex-col gap-3 flex-[1_1_320px] ${
        bordered ? "border-2 border-[#E7DBFF]" : ""
      } ${className}`}
      style={{ backgroundColor: bg }}
    >
      <h2 className="text-[24px] font-extrabold tracking-[-0.045em]">{title}</h2>
      {children}
    </section>
  );
}

export function DataRow({
  left,
  right,
}: {
  left: React.ReactNode;
  right: React.ReactNode;
}) {
  return (
    <div className="flex justify-between items-center gap-3 border-b border-[#24103F]/18 py-2.5 last:border-b-0">
      <div className="text-[15px]">{left}</div>
      <div className="text-[15px] font-extrabold text-right shrink-0">{right}</div>
    </div>
  );
}
