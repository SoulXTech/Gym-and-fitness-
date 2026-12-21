"use client";

import React, { useEffect } from "react";
import Link from "next/link";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("IronDesk server error:", error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#FAF8FF] text-[#24103F] flex items-center justify-center p-6">
      <div className="max-w-[540px] w-full rounded-[32px] bg-[#24103F] text-white p-8 flex flex-col gap-4">
        <h1 className="text-[32px] font-extrabold tracking-[-0.045em] text-[#FF7A2F]">
          Something went wrong
        </h1>
        <p className="text-[#E7DBFF] leading-relaxed">
          {error.message || "A server error occurred while loading this page."}
        </p>
        {error.digest && (
          <p className="text-[13px] font-semibold text-[#9BE8C4]">
            Digest: {error.digest}
          </p>
        )}
        <p className="text-[14px] text-[#FFD9C2]">
          If deploying on Vercel, verify that <code>DATABASE_URL</code> (or{" "}
          <code>POSTGRES_URL</code>) and <code>AUTH_SECRET</code> are set in Project
          Environment Variables.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={reset}
            className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F]"
          >
            Try again
          </button>
          <Link
            href="/"
            className="btn-pill border-2 border-white text-white no-underline hover:no-underline"
          >
            Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
