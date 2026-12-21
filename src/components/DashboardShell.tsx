"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

export interface DashboardTab {
  id: string;
  label: string;
}

interface DashboardShellProps {
  tabs: DashboardTab[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
  bannerTitle: string;
  bannerSubtitle?: string;
  userName: string;
  userRoleLabel: string;
  children: React.ReactNode;
}

export function DashboardShell({
  tabs,
  activeTab,
  onTabChange,
  bannerTitle,
  bannerSubtitle,
  userName,
  userRoleLabel,
  children,
}: DashboardShellProps) {
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#FAF8FF] text-[#24103F] flex flex-col">
      {/* Floating Plum Top Bar (no sidebar!) */}
      <nav
        aria-label="Workspace navigation"
        className="mx-3 sm:mx-4 mt-4 px-4 py-3 rounded-[32px] bg-[#24103F] text-white flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="min-h-[44px] inline-flex items-center text-[24px] font-extrabold tracking-[-0.045em] text-[#FF7A2F] no-underline hover:no-underline"
          >
            IronDesk
          </Link>
          <span className="text-[13px] font-semibold px-3 py-1 rounded-full bg-[#4B1D7A] text-[#E7DBFF]">
            {userName} · {userRoleLabel}
          </span>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto justify-between md:justify-end">
          <div className="dash-tabs" role="tablist" aria-label="Dashboard sections">
            {tabs.map((tab) => {
              const isActive = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onTabChange(tab.id)}
                  className={`min-h-[44px] px-[18px] rounded-full whitespace-nowrap font-semibold text-[15px] cursor-pointer transition-colors ${
                    isActive
                      ? "bg-[#FF7A2F] text-[#24103F]"
                      : "bg-transparent text-white hover:bg-white/10"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className="min-h-[44px] min-w-[44px] px-3.5 rounded-full border-2 border-white/30 text-white hover:bg-white/10 inline-flex items-center justify-center gap-1.5 font-semibold text-[14px] shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </nav>

      {/* Main Content */}
      <main className="p-4 sm:p-7 flex flex-col gap-4 max-w-[1400px] w-full mx-auto">
        {/* Violet Title Banner with Abstract Circles */}
        <div className="relative overflow-clip rounded-[32px] bg-[#4B1D7A] text-white p-6 sm:p-8">
          <div
            aria-hidden="true"
            className="absolute -right-[56px] -top-[42px] w-[124px] h-[124px] sm:-right-[30px] sm:-top-[70px] sm:w-[220px] sm:h-[220px] rounded-full bg-[#FF7A2F]"
          />
          <div
            aria-hidden="true"
            className="absolute right-[42px] -bottom-[40px] w-[80px] h-[80px] border-[14px] sm:right-[130px] sm:-bottom-[60px] sm:w-[130px] sm:h-[130px] sm:border-[22px] rounded-full border-[#9BE8C4]"
          />
          <div className="relative z-10 max-w-[74%] sm:max-w-[65%] flex flex-col gap-1">
            <h1 className="text-[30px] sm:text-[34px] font-extrabold tracking-[-0.045em]">
              {bannerTitle}
            </h1>
            {bannerSubtitle && (
              <p className="text-[#E7DBFF] text-[15px] font-semibold">
                {bannerSubtitle}
              </p>
            )}
          </div>
        </div>

        {children}
      </main>
    </div>
  );
}
