import React from "react";

interface HeroAbstractArtProps {
  spinOnScroll?: boolean;
  className?: string;
}

export function HeroAbstractArt({
  spinOnScroll = false,
  className = "",
}: HeroAbstractArtProps) {
  const layerClass = (idx: 1 | 2 | 3 | 4) =>
    spinOnScroll ? `hero-art-layer hero-spin-${idx}` : "";

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 420 400"
      className={`block w-full mx-auto overflow-visible ${className}`}
      fill="none"
      strokeLinecap="round"
    >
      <g className={layerClass(1)} data-spin-deg="90">
        <circle cx="215" cy="200" r="175" fill="#4B1D7A" />
        <circle
          cx="215"
          cy="200"
          r="205"
          fill="none"
          stroke="#E7DBFF"
          strokeWidth="1.5"
        />
      </g>

      <g className={layerClass(2)} data-spin-deg="-220">
        <circle cx="170" cy="230" r="115" fill="#FF7A2F" />
        <path
          d="M215 25a175 175 0 0 1 175 175H215Z"
          fill="#E7DBFF"
        />
      </g>

      <g className={layerClass(3)} data-spin-deg="300">
        <circle
          cx="215"
          cy="200"
          r="82"
          fill="none"
          stroke="#24103F"
          strokeWidth="34"
        />
        <circle cx="215" cy="200" r="24" fill="#fff" />
        <path
          d="M20 330Q150 180 390 90"
          stroke="#fff"
          strokeWidth="3"
        />
      </g>

      <g className={layerClass(4)} data-spin-deg="-120">
        <circle cx="52" cy="95" r="28" fill="#9BE8C4" />
        <circle
          cx="372"
          cy="318"
          r="44"
          fill="none"
          stroke="#FF7A2F"
          strokeWidth="14"
        />
        <rect
          x="60"
          y="340"
          width="150"
          height="26"
          rx="13"
          fill="#E7DBFF"
          transform="rotate(-28 135 353)"
        />
      </g>
    </svg>
  );
}
