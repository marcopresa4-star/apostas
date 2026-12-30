"use client";

import type { TodayGame } from "@/components/TodayList";

const minutes = (time: string): number => {
  const [h, m] = time.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
};

// Today's games on a dial: the hour gives the angle; the clearer the favourite,
// the further out, the bigger and the brighter.
export default function DayRadar({ games, onOpen }: { games: TodayGame[]; onOpen: (g: TodayGame) => void }) {
  const times = games.map((g) => minutes(g.time));
  const from = Math.floor(Math.min(...times) / 60) * 60;
  const to = Math.max(from + 60, Math.ceil(Math.max(...times) / 60) * 60);
  const point = (time: number, r: number) => {
    const rad = ((-135 + ((time - from) / (to - from)) * 270 - 90) * Math.PI) / 180;
    return { x: 200 + r * Math.cos(rad), y: 165 + r * Math.sin(rad) };
  };
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60);
  const step = Math.ceil(hours.length / 9);
  return (
    <svg viewBox="0 0 400 310" className="day-radar" role="group" aria-label="Jogos de hoje por hora">
      {[60, 100, 140].map((r) => (
        <circle key={r} cx="200" cy="165" r={r} />
      ))}
      {hours
        .filter((_, i) => i % step === 0)
        .map((t) => (
          <text key={t} x={point(t, 156).x} y={point(t, 156).y + 4} textAnchor="middle">
            {t / 60}h
          </text>
        ))}
      {games.map((g, i) => {
        const best = Math.max(g.cells.h, g.cells.a);
        const strength = Math.max(0, Math.min(1, (best - 0.35) / 0.4));
        // Games at the same hour with the same odds would sit on each other.
        const same = games.slice(0, i).filter((o) => o.time === g.time).length;
        const p = point(minutes(g.time) + same * 9, 60 + strength * 80);
        const label = `${g.time} · ${g.home} – ${g.away} · favorito ${Math.round(best * 100)}%`;
        return (
          <g key={g.key} role="button" tabIndex={0} aria-label={label} onClick={() => onOpen(g)} onKeyDown={(e) => e.key === "Enter" && onOpen(g)}>
            <title>{label}</title>
            <circle className="halo" cx={p.x} cy={p.y} r={8 + strength * 14} opacity={0.1 + strength * 0.3} />
            <circle className="dot" cx={p.x} cy={p.y} r={5 + strength * 5} opacity={0.45 + strength * 0.55} />
          </g>
        );
      })}
      <text x="200" y="162" textAnchor="middle" className="count">
        {games.length}
      </text>
      <text x="200" y="178" textAnchor="middle">
        jogos hoje
      </text>
    </svg>
  );
}
