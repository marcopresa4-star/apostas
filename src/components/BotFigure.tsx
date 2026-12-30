import { useId } from "react";
import type { BotMarket } from "@/lib/bots";

// Each bot is a little floating robot in the colour of its market, so there
// is nothing to choose.
const INK = "#141a2e";

const KITS: Record<BotMarket, { colour: string; happy: boolean }> = {
  mais1: { colour: "#1f9d55", happy: true },
  home: { colour: "#3457d5", happy: false },
  away: { colour: "#d9601a", happy: true },
  draw: { colour: "#d99a14", happy: true },
  over25: { colour: "#e0455a", happy: false },
  btts: { colour: "#8a57d6", happy: true },
  fh_over05: { colour: "#0f8b8d", happy: false },
  sh_over15: { colour: "#5a6478", happy: false },
};

export default function BotFigure({ market, on = true, size = 82 }: { market: BotMarket; on?: boolean; size?: number }) {
  const { colour, happy } = KITS[market] ?? KITS.mais1;
  const metal = useId();
  return (
    <svg className="bot-figure" data-on={on} width={size} height={(size * 116) / 112} viewBox="-4 0 112 116" aria-hidden>
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fdfdff" />
          <stop offset="1" stopColor="#b9c1d3" />
        </linearGradient>
      </defs>
      <ellipse cx="52" cy="112" rx="22" ry="4" fill="#000" opacity=".12" />
      <g className="drone">
        <ellipse cx="52" cy="97" rx="16" ry="4" fill={colour} opacity=".35" />
        <ellipse cx="52" cy="102" rx="10" ry="2.5" fill={colour} opacity=".2" />
        <path d="M52 18V8" stroke={INK} strokeWidth="3" />
        <circle className="antenna" cx="52" cy="8" r="4.5" fill={colour} />
        <circle cx="52" cy="54" r="36" fill={`url(#${metal})`} stroke={INK} strokeWidth="2.5" />
        <path d="M19 68q33 20 66 0l-5 10q-28 22-56 0z" fill={colour} />
        <ellipse cx="52" cy="48" rx="28" ry="19" fill={INK} />
        <g className="eyes">
          {[42, 62].map((x) =>
            !on ? (
              <path key={x} d={`M${x - 5} 49h10`} stroke={colour} strokeWidth="3.5" strokeLinecap="round" />
            ) : happy ? (
              <path key={x} d={`M${x - 5} 50q5 -8 10 0`} stroke={colour} strokeWidth="4" fill="none" strokeLinecap="round" />
            ) : (
              <g key={x}>
                <ellipse cx={x} cy="48" rx="5" ry="6" fill={colour} />
                <circle cx={x + 1.8} cy="46" r="1.7" fill="#fff" />
              </g>
            ),
          )}
        </g>
        <ellipse cx="10" cy="60" rx="7" ry="11" transform="rotate(20 10 60)" fill={colour} stroke={INK} strokeWidth="2" />
        <ellipse cx="94" cy="60" rx="7" ry="11" transform="rotate(-20 94 60)" fill={colour} stroke={INK} strokeWidth="2" />
      </g>
    </svg>
  );
}
