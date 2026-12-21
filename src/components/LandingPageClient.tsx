"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ArrowRight } from "lucide-react";
import { HeroAbstractArt } from "./HeroAbstractArt";
import type { GymSettings, PlanRecord } from "@/lib/queries/public";

interface LandingPageClientProps {
  settings: GymSettings;
  plans: PlanRecord[];
}

const HERO_WORDS = [
  { text: "Stronger", color: "#FF7A2F", rotate: "-3deg", delay: "0s", block: false },
  { text: "than", color: "#FFFFFF", rotate: "2deg", delay: "0.08s", block: false },
  { text: "you", color: "#9BE8C4", rotate: "-2deg", delay: "0.16s", block: false },
  { text: "were", color: "#E7DBFF", rotate: "2deg", delay: "0.24s", block: false },
  { text: "on", color: "#FFFFFF", rotate: "0deg", delay: "0.32s", block: false },
  { text: "Monday!", color: "#24103F", rotate: "-3deg", delay: "0.4s", block: true },
] as const;

const TRAIN_CARDS = [
  {
    title: "Strength floor",
    copy: "Racks, barbells and plates, with coaches who check your form.",
    bg: "#E7DBFF",
    rotate: "-1.5deg",
    art: (
      <svg
        aria-hidden="true"
        viewBox="0 0 200 180"
        className="w-42.5 block mx-auto overflow-visible"
        fill="none"
        strokeLinecap="round"
      >
        <rect x="30" y="130" width="26" height="40" rx="13" fill="#24103F" />
        <rect x="70" y="96" width="26" height="74" rx="13" fill="#4B1D7A" />
        <rect x="110" y="62" width="26" height="108" rx="13" fill="#FF7A2F" />
        <rect x="150" y="28" width="26" height="142" rx="13" fill="#24103F" />
      </svg>
    ),
  },
  {
    title: "Conditioning",
    copy: "Kettlebells and circuits that build stamina without wasting time.",
    bg: "#FFD9C2",
    rotate: "1.5deg",
    art: (
      <svg
        aria-hidden="true"
        viewBox="0 0 200 180"
        className="w-42.5 block mx-auto overflow-visible"
        fill="none"
        strokeLinecap="round"
      >
        <circle cx="80" cy="90" r="65" fill="#FF7A2F" />
        <circle cx="125" cy="90" r="65" fill="none" stroke="#24103F" strokeWidth="12" />
        <circle cx="150" cy="45" r="16" fill="#4B1D7A" />
      </svg>
    ),
  },
  {
    title: "Personal training",
    copy: "One coach, one plan, and every session tracked.",
    bg: "#D5F2E3",
    rotate: "-1deg",
    art: (
      <svg
        aria-hidden="true"
        viewBox="0 0 200 180"
        className="w-42.5 block mx-auto overflow-visible"
        fill="none"
        strokeLinecap="round"
      >
        <circle cx="100" cy="90" r="75" fill="none" stroke="#24103F" strokeWidth="13" />
        <circle cx="100" cy="90" r="48" fill="none" stroke="#4B1D7A" strokeWidth="13" />
        <circle cx="100" cy="90" r="21" fill="none" stroke="#FF7A2F" strokeWidth="13" />
      </svg>
    ),
  },
] as const;

const BARBELL_PLATES = [
  { side: "left" as const, offsetPct: "22%", topPx: 10, heightPx: 200, color: "#FF7A2F", x: "-160px", step: "plate-step-1", delayMs: 0 },
  { side: "right" as const, offsetPct: "22%", topPx: 10, heightPx: 200, color: "#FF7A2F", x: "160px", step: "plate-step-1", delayMs: 0 },
  { side: "left" as const, offsetPct: "15%", topPx: 30, heightPx: 160, color: "#E7DBFF", x: "-160px", step: "plate-step-2", delayMs: 140 },
  { side: "right" as const, offsetPct: "15%", topPx: 30, heightPx: 160, color: "#E7DBFF", x: "160px", step: "plate-step-2", delayMs: 140 },
  { side: "left" as const, offsetPct: "8%", topPx: 50, heightPx: 120, color: "#9BE8C4", x: "-160px", step: "plate-step-3", delayMs: 280 },
  { side: "right" as const, offsetPct: "8%", topPx: 50, heightPx: 120, color: "#9BE8C4", x: "160px", step: "plate-step-3", delayMs: 280 },
] as const;

const MILESTONES = [
  { label: "Month 1", color: "#FF7A2F", copy: "Learn the lifts with a coach beside you." },
  { label: "Month 3", color: "#E7DBFF", copy: "Add weight and watch your attendance build." },
  { label: "Month 6", color: "#9BE8C4", copy: "Train with a plan and numbers you own." },
] as const;

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function LandingPageClient({ settings, plans }: LandingPageClientProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [interest, setInterest] = useState("Free trial");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    message: string;
    trialPassCode: string | null;
  } | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    const supportsTimeline =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline: view()");

    if (supportsTimeline) return;

    // Fallback for browsers without CSS scroll-driven animation-timeline
    const riseEls = Array.from(root.querySelectorAll<HTMLElement>(".rise-card"));
    riseEls.forEach((el) => el.classList.add("js-fallback-rise"));

    const plateEls = Array.from(root.querySelectorAll<HTMLElement>(".plate-load"));
    plateEls.forEach((el) => el.classList.add("js-fallback-plate"));

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const target = entry.target as HTMLElement;
          if (target.classList.contains("barbell-section")) {
            plateEls.forEach((plate) => {
              const delay = Number(plate.dataset.delayMs || 0);
              window.setTimeout(() => plate.classList.add("is-visible"), delay);
            });
          } else {
            target.classList.add("is-visible");
          }
          observer.unobserve(target);
        }
      },
      { threshold: 0.18 }
    );

    riseEls.forEach((el) => observer.observe(el));
    const barbell = root.querySelector(".barbell-section");
    if (barbell) observer.observe(barbell);

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const progress = Math.min(1, Math.max(0, window.scrollY / 900));
        const layers = root.querySelectorAll<SVGGElement>(".hero-art-layer");
        layers.forEach((layer) => {
          const deg = Number(layer.dataset.spinDeg || 0);
          layer.style.transform = `rotate(${(deg * progress).toFixed(2)}deg)`;
        });

        const band = root.querySelector<HTMLElement>(".band-slide-text");
        if (band) {
          const rect = band.getBoundingClientRect();
          const vh = window.innerHeight || 800;
          const ratio = Math.min(1, Math.max(0, (vh - rect.top) / (vh + rect.height)));
          const shift = 18 - ratio * 36;
          band.style.transform = `translateX(${shift.toFixed(2)}%)`;
        }
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  function choosePlan(planName: string) {
    setInterest(planName);
    setSubmittedResult(null);
    const section = document.getElementById("join");
    section?.scrollIntoView({ behavior: "smooth" });
    window.setTimeout(() => nameInputRef.current?.focus(), 350);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, email, interest, notes }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Please check your details and try again.");
      } else {
        setSubmittedResult({
          message: data.message,
          trialPassCode: data.inquiry?.trial_pass_code ?? null,
        });
        setName("");
        setPhone("");
        setEmail("");
        setNotes("");
      }
    } catch {
      setErrorMsg("Network error submitting inquiry. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div ref={rootRef} className="min-h-screen bg-[#FAF8FF] text-[#24103F] overflow-x-clip">
      {/* 1. Plum hero with rounded bottom corners */}
      <header className="bg-[#24103F] text-white px-[5%] sm:px-[6%] pb-16 rounded-b-[48px]">
        <nav
          aria-label="Primary navigation"
          className="flex flex-wrap items-center justify-between gap-4 py-5"
        >
          <Link
            href="/"
            className="min-h-11 inline-flex items-center text-[24px] font-extrabold tracking-[-0.045em] text-white no-underline hover:no-underline"
          >
            {settings.gym_name}
          </Link>
          <div className="flex items-center gap-5 sm:gap-7">
            <a href="#plans" className="hidden sm:inline-flex min-h-11 min-w-11 justify-center items-center font-semibold text-white hover:underline">
              Plans
            </a>
            <a href="#visit" className="hidden sm:inline-flex min-h-11 min-w-11 justify-center items-center font-semibold text-white hover:underline">
              Timings
            </a>
            <a href="#join" className="hidden sm:inline-flex min-h-11 min-w-11 justify-center items-center font-semibold text-white hover:underline">
              Contact
            </a>
            <Link
              href="/login"
              className="hidden sm:inline-flex min-h-11 min-w-11 justify-center items-center font-semibold text-[#9BE8C4] hover:underline"
            >
              Live demo
            </Link>
            <Link
              href="/login"
              className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] hover:bg-[#ff8e4d] no-underline hover:no-underline"
            >
              Member login
            </Link>
          </div>
        </nav>

        <div className="flex flex-wrap items-center gap-10 pt-6">
          <div className="flex flex-col gap-7 flex-[1_1_440px]">
            <h1 className="hh text-[52px] sm:text-[clamp(56px,8vw,112px)] leading-[1.08]">
              {HERO_WORDS.map((word) => (
                <React.Fragment key={word.text}>
                  <span
                    className="w"
                    style={{
                      color: word.color,
                      transform: `rotate(${word.rotate})`,
                      animationDelay: word.delay,
                      ...(word.block
                        ? {
                            background: "#FF7A2F",
                            padding: "0 0.2em",
                            borderRadius: "0.3em",
                          }
                        : {}),
                    }}
                  >
                    {word.text}
                  </span>{" "}
                </React.Fragment>
              ))}
            </h1>

            <p className="text-[20px] leading-[1.6] max-w-[42ch] text-[#E7DBFF]">
              {settings.tagline}
            </p>

            <div className="flex flex-wrap gap-4 items-center">
              <a
                href="#join"
                onClick={() => setInterest("Free trial")}
                className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] hover:bg-[#ff8e4d] no-underline hover:no-underline"
              >
                Get a free trial pass
              </a>
              <a
                href="#plans"
                className="btn-pill border-2 border-white text-white bg-transparent hover:bg-white/10 no-underline hover:no-underline"
              >
                See plans
              </a>
            </div>
          </div>

          <div className="flex-[1_1_320px] max-w-135 w-full mx-auto">
            <HeroAbstractArt spinOnScroll />
          </div>
        </div>
      </header>

      {/* 3. Tilted tangerine band */}
      <div
        className="bg-[#FF7A2F] text-[#24103F] my-7 -mx-5 py-4.5 px-10 overflow-clip"
        style={{ transform: "rotate(-1.5deg)" }}
      >
        <h2 className="band-slide-text text-center text-[28px] sm:text-[34px] font-extrabold tracking-[-0.045em] whitespace-nowrap">
          Lift. Sweat. Recover. Come back.
        </h2>
      </div>

      {/* Main Content */}
      <main className="flex flex-col gap-7 px-4 sm:px-[6%] py-10 pb-16 max-w-330 mx-auto">
        {/* 4. Train your way */}
        <h2 className="text-[34px] font-extrabold tracking-[-0.045em]">Train your way</h2>
        <div className="flex flex-wrap items-stretch gap-6">
          {TRAIN_CARDS.map((card) => (
            <article
              key={card.title}
              className="rise-card flex flex-col gap-3 flex-[1_1_280px] rounded-4xl p-7 text-[#24103F]"
              style={{
                backgroundColor: card.bg,
                transform: `rotate(${card.rotate})`,
              }}
            >
              {card.art}
              <h3 className="text-[24px] font-extrabold tracking-[-0.045em]">{card.title}</h3>
              <p className="leading-normal font-normal">{card.copy}</p>
            </article>
          ))}
        </div>

        {/* 5. Progress, one plate at a time */}
        <section className="barbell-section flex flex-col gap-8 bg-[#24103F] text-white rounded-[40px] px-5 sm:px-8 py-10 mt-9">
          <h2 className="text-[34px] font-extrabold tracking-[-0.045em]">
            Progress, one plate at a time
          </h2>

          <div aria-hidden="true" className="relative h-55 overflow-hidden">
            <div className="absolute left-[3%] right-[3%] top-26 h-3 rounded-md bg-white" />
            {BARBELL_PLATES.map((plate, i) => (
              <div
                key={i}
                data-delay-ms={plate.delayMs}
                className={`plate-load ${plate.step} absolute w-[5%] rounded-[14px]`}
                style={
                  {
                    [plate.side]: plate.offsetPct,
                    top: `${plate.topPx}px`,
                    height: `${plate.heightPx}px`,
                    backgroundColor: plate.color,
                    "--plate-x": plate.x,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          <div className="flex flex-wrap items-start gap-7">
            {MILESTONES.map((m) => (
              <div key={m.label} className="rise-card flex flex-col gap-2 flex-[1_1_220px]">
                <h3
                  className="text-[24px] font-extrabold tracking-[-0.045em]"
                  style={{ color: m.color }}
                >
                  {m.label}
                </h3>
                <p className="leading-[1.6] text-[#FAF8FF]">{m.copy}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 6. Pick your plan */}
        <h2 id="plans" className="text-[34px] font-extrabold tracking-[-0.045em] mt-9 scroll-mt-6">
          Pick your plan
        </h2>
        <div className="flex flex-wrap items-stretch gap-6">
          {plans.map((plan) => {
            const themeStyles =
              plan.card_theme === "tangerine"
                ? { bg: "#FF7A2F", fg: "#24103F" }
                : plan.card_theme === "violet"
                  ? { bg: "#4B1D7A", fg: "#FFFFFF" }
                  : { bg: "#FFFFFF", fg: "#24103F" };

            return (
              <article
                key={plan.id}
                className="rise-card flex flex-col gap-3 flex-[1_1_280px] p-8 rounded-4xl border-2 border-[#24103F]"
                style={{ backgroundColor: themeStyles.bg, color: themeStyles.fg }}
              >
                <h3 className="text-[24px] font-extrabold tracking-[-0.045em]">{plan.name}</h3>
                <p>
                  <strong className="font-extrabold text-[44px] sm:text-[52px] tracking-[-0.04em]">
                    {formatInr(plan.price_inr)}
                  </strong>{" "}
                  <span>{plan.billing_label}</span>
                </p>
                {plan.features.map((feat, idx) => (
                  <p
                    key={idx}
                    className="border-t border-current/30 pt-2.5 font-normal"
                  >
                    {feat}
                  </p>
                ))}
                <button
                  type="button"
                  onClick={() => choosePlan(plan.name)}
                  className="btn-pill border-2 border-current bg-transparent hover:bg-black/10 mt-auto w-full sm:w-auto self-start"
                  style={{ color: themeStyles.fg }}
                >
                  Choose {plan.name}
                </button>
              </article>
            );
          })}
        </div>

        {/* 7. Visit us + Free Trial & Inquiry Form */}
        <div className="flex flex-wrap items-stretch gap-6 mt-9">
          <section
            id="visit"
            className="flex flex-col gap-4 flex-[1_1_320px] rounded-3xl bg-[#24103F] text-white p-8 scroll-mt-6"
          >
            <h2 className="text-[34px] font-extrabold tracking-[-0.045em]">Visit us</h2>
            <div>
              <p className="text-[#E7DBFF]">Monday to Saturday</p>
              <strong className="text-[24px] font-extrabold text-[#FF7A2F]">
                {settings.weekday_hours}
              </strong>
            </div>
            <div>
              <p className="text-[#E7DBFF]">Sunday</p>
              <strong className="text-[24px] font-extrabold text-[#FF7A2F]">
                {settings.sunday_hours}
              </strong>
            </div>
            <div className="pt-2 border-t border-white/15">
              <p className="font-semibold text-white">{settings.address}</p>
              <p className="text-[#E7DBFF] mt-1">{settings.phone}</p>
            </div>
          </section>

          <section
            id="join"
            className="flex flex-col gap-3 flex-[1_1_320px] rounded-3xl bg-white border-2 border-[#E7DBFF] text-[#24103F] p-8 scroll-mt-6"
          >
            <h2 className="text-[34px] font-extrabold tracking-[-0.045em]">Say hello</h2>
            <p className="text-[15px] text-[#4B1D7A] font-semibold">
              Book a free {settings.trial_days}-day trial pass or ask about plans.
            </p>

            {submittedResult ? (
              <div
                role="status"
                className="rounded-3xl bg-[#D5F2E3] border-2 border-[#24103F] p-5 flex flex-col gap-3"
              >
                <div className="flex items-center gap-2 font-extrabold text-[18px]">
                  <CheckCircle2 className="w-6 h-6 shrink-0" aria-hidden="true" />
                  <span>You are in!</span>
                </div>
                <p className="font-semibold">{submittedResult.message}</p>
                {submittedResult.trialPassCode && (
                  <p className="inline-block self-start px-4 py-2 rounded-full bg-[#24103F] text-[#9BE8C4] font-extrabold tracking-wide">
                    Pass Code: {submittedResult.trialPassCode}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setSubmittedResult(null)}
                  className="btn-pill border-2 border-[#24103F] self-start"
                >
                  Send another inquiry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="inq-name" className="font-semibold text-[15px]">
                    Name
                  </label>
                  <input
                    ref={nameInputRef}
                    id="inq-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="min-h-11 rounded-xl border border-[#6b7194] px-3 text-[16px] bg-white text-[#24103F]"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="inq-phone" className="font-semibold text-[15px]">
                    Phone
                  </label>
                  <input
                    id="inq-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98450 12345"
                    className="min-h-11 rounded-xl border border-[#6b7194] px-3 text-[16px] bg-white text-[#24103F]"
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="flex flex-col gap-1 flex-1">
                    <label htmlFor="inq-interest" className="font-semibold text-[15px]">
                      I want
                    </label>
                    <select
                      id="inq-interest"
                      value={interest}
                      onChange={(e) => setInterest(e.target.value)}
                      className="min-h-11 rounded-xl border border-[#6b7194] px-3 text-[16px] bg-white text-[#24103F]"
                    >
                      <option value="Free trial">
                        Free {settings.trial_days}-day trial pass
                      </option>
                      {plans.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name} ({formatInr(p.price_inr)})
                        </option>
                      ))}
                      <option value="Personal training">Personal training</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1 flex-1">
                    <label htmlFor="inq-email" className="font-semibold text-[15px]">
                      Email (optional)
                    </label>
                    <input
                      id="inq-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="min-h-11 rounded-xl border border-[#6b7194] px-3 text-[16px] bg-white text-[#24103F]"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="inq-notes" className="font-semibold text-[15px]">
                    Goals or preferred time (optional)
                  </label>
                  <input
                    id="inq-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Morning barbell basics"
                    className="min-h-11 rounded-xl border border-[#6b7194] px-3 text-[16px] bg-white text-[#24103F]"
                  />
                </div>

                {errorMsg && (
                  <p
                    role="alert"
                    className="rounded-xl bg-[#FFD9C2] border-2 border-[#24103F] px-3 py-2 text-[14px] font-semibold"
                  >
                    {errorMsg}
                  </p>
                )}

                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-pill bg-[#FF7A2F] border-2 border-[#FF7A2F] text-[#24103F] hover:bg-[#ff8e4d]"
                  >
                    {submitting ? "Sending..." : "Send inquiry"}
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <Link
                    href="/login"
                    className="btn-pill border-2 border-[#24103F] text-[#24103F] hover:bg-[#E7DBFF]/50 no-underline hover:no-underline"
                  >
                    Already a member?
                  </Link>
                </div>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
