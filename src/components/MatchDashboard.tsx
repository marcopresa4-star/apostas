import Link from "next/link";
import type { ReactNode } from "react";
import { Crest, FormDots, Ring } from "./ui";

export interface SideStats {
  name: string;
  // Newest first.
  games: { gf: number; ga: number; result: "V" | "E" | "D" }[];
  corners: number | null; // per game
}

const num = (v: number) => v.toFixed(1).replace(".", ",");
const share = (games: SideStats["games"], test: (g: SideStats["games"][number]) => boolean) =>
  games.length > 0 ? games.filter(test).length / games.length : 0;
const mean = (games: SideStats["games"], of: (g: SideStats["games"][number]) => number) =>
  games.length > 0 ? games.reduce((sum, g) => sum + of(g), 0) / games.length : 0;

function Versus({ label, home, away, text }: { label: string; home: number; away: number; text: (v: number) => string }) {
  const top = Math.max(home, away) || 1;
  return (
    <div className="dash-row">
      <span>{text(home)}</span>
      <span className="dash-bar justify-end">
        <i className="dash-home" style={{ width: `${(home / top) * 100}%` }} />
      </span>
      <span className="dash-label">{label}</span>
      <span className="dash-bar">
        <i className="dash-away" style={{ width: `${(away / top) * 100}%` }} />
      </span>
      <span className="text-right">{text(away)}</span>
    </div>
  );
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const points = (g: SideStats["games"][number]) => (g.result === "V" ? 3 : g.result === "E" ? 1 : 0);

// The two sides as shapes: the further out, the stronger on that axis.
function Radar({ home, away }: { home: SideStats; away: SideStats }) {
  const axes: [string, (s: SideStats) => number][] = [
    ["Ataque", (s) => clamp(mean(s.games, (g) => g.gf) / 3)],
    ["Defesa", (s) => clamp(1 - mean(s.games, (g) => g.ga) / 3)],
    ["Forma", (s) => clamp(mean(s.games, points) / 3)],
    ["Ambas marcam", (s) => share(s.games, (g) => g.gf > 0 && g.ga > 0)],
    ["Mais de 2,5", (s) => share(s.games, (g) => g.gf + g.ga > 2)],
  ];
  const at = (i: number, r: number) => {
    const angle = (i / axes.length) * 2 * Math.PI - Math.PI / 2;
    return [150 + Math.cos(angle) * r * 80, 105 + Math.sin(angle) * r * 80];
  };
  const shape = (of: (i: number) => number) => axes.map((_, i) => at(i, of(i)).join(",")).join(" ");
  if (home.games.length === 0 || away.games.length === 0) return null;
  return (
    <div className="dash-card">
      <h3 className="dash-title">Radar · últimos 10 jogos</h3>
      <svg viewBox="0 0 300 200" className="chart-reveal mx-auto h-72 w-full" role="img" aria-label={`Comparação em radar entre ${home.name} e ${away.name}`}>
        {[0.33, 0.66, 1].map((r) => (
          <polygon key={r} points={shape(() => r)} fill="none" stroke="var(--line)" />
        ))}
        {[home, away].map((s, side) => (
          <polygon
            key={side}
            points={shape((i) => axes[i][1](s))}
            fill={side === 0 ? "var(--home)" : "var(--away)"}
            fillOpacity="0.18"
            stroke={side === 0 ? "var(--home)" : "var(--away)"}
            strokeWidth="2"
          />
        ))}
        {axes.map(([label], i) => {
          const [x, y] = at(i, 1.18);
          return (
            <text key={label} x={x} y={y} textAnchor={x > 160 ? "start" : x < 140 ? "end" : "middle"} dominantBaseline="middle" fontSize="9" fill="currentColor">
              {label}
            </text>
          );
        })}
      </svg>
      <p className="flex flex-wrap gap-4 text-xs text-neutral-400">
        <span><i className="dash-dot dash-home" />{home.name}</span>
        <span><i className="dash-dot dash-away" />{away.name}</span>
      </p>
    </div>
  );
}

// Goals scored in the last games, oldest on the left.
function GoalsChart({ home, away }: { home: SideStats; away: SideStats }) {
  const series = [home, away].map((s) => s.games.slice(0, 8).map((g) => g.gf).reverse());
  const top = Math.max(2, ...series.flat());
  // A smooth line: each step bends halfway between two games.
  const curve = (values: number[]) => {
    const pts = values.map((v, i) => [8 + (i * 284) / Math.max(1, values.length - 1), 72 - (v / top) * 64]);
    return pts.map(([x, y], i) => {
      if (i === 0) return `M${x} ${y}`;
      const [px, py] = pts[i - 1];
      const mid = (px + x) / 2;
      return `C${mid} ${py} ${mid} ${y} ${x} ${y}`;
    }).join(" ");
  };
  const tones = ["var(--home)", "var(--away)"];
  return (
    <div className="dash-card">
      <h3 className="dash-title">Golos marcados nos últimos jogos</h3>
      <svg viewBox="0 0 300 80" preserveAspectRatio="none" className="chart-reveal h-32 w-full" role="img" aria-label={`Golos marcados por ${home.name} e ${away.name}`}>
        <defs>
          {tones.map((tone, i) => (
            <linearGradient key={tone} id={`goals-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={tone} stopOpacity="0.22" />
              <stop offset="1" stopColor={tone} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        <path d="M0 8H300M0 40H300M0 72H300" stroke="var(--line)" />
        {series.map((values, i) =>
          values.length > 1 ? (
            <g key={tones[i]}>
              <path d={`${curve(values)} L292 72 L8 72 Z`} fill={`url(#goals-${i})`} />
              <path d={curve(values)} fill="none" stroke={tones[i]} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </g>
          ) : null,
        )}
      </svg>
      <p className="mt-2 flex flex-wrap gap-4 text-xs text-neutral-400">
        <span><i className="dash-dot dash-home" />{home.name}</span>
        <span><i className="dash-dot dash-away" />{away.name}</span>
      </p>
    </div>
  );
}

// The match on one screen: next games, the two sides face to face, the pick.
export default function MatchDashboard({
  home,
  away,
  upcoming,
  markets,
  pick,
}: {
  home: SideStats;
  away: SideStats;
  upcoming: { href: string; when: string; home: string; away: string; current: boolean }[];
  markets: { label: string; value: number }[];
  pick: ReactNode;
}) {
  const sides = [home, away];
  return (
    <div className="dash" data-side={upcoming.length > 0}>
      {upcoming.length > 0 && (
        <div className="dash-card dash-next">
          <h3 className="dash-title">Próximos jogos</h3>
          {upcoming.map((g) => (
            <Link key={`${g.home}|${g.away}|${g.when}`} href={g.href} aria-current={g.current ? "page" : undefined} className="dash-game">
              <small>{g.when}</small>
              <span>{g.home}</span>
              <span>{g.away}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="min-w-0 space-y-3">
        <div className="dash-card">
          <h3 className="dash-title">Frente a frente · últimos 10 jogos</h3>
          <div className="faceoff">
            <span><Crest name={home.name} size={34} />{home.name}</span>
            <span>{away.name}<Crest name={away.name} size={34} /></span>
          </div>
          <Versus label="Pontos por jogo" home={mean(home.games, points)} away={mean(away.games, points)} text={num} />
          <Versus label="Golos marcados" home={mean(home.games, (g) => g.gf)} away={mean(away.games, (g) => g.gf)} text={num} />
          <Versus label="Golos sofridos" home={mean(home.games, (g) => g.ga)} away={mean(away.games, (g) => g.ga)} text={num} />
          {home.corners !== null && away.corners !== null && (
            <Versus label="Cantos" home={home.corners} away={away.corners} text={num} />
          )}
          <Versus
            label="Ambas marcam"
            home={share(home.games, (g) => g.gf > 0 && g.ga > 0)}
            away={share(away.games, (g) => g.gf > 0 && g.ga > 0)}
            text={(v) => `${Math.round(v * 100)}%`}
          />
          <Versus
            label="Mais de 2,5"
            home={share(home.games, (g) => g.gf + g.ga > 2)}
            away={share(away.games, (g) => g.gf + g.ga > 2)}
            text={(v) => `${Math.round(v * 100)}%`}
          />
          <Versus
            label="Sem sofrer"
            home={share(home.games, (g) => g.ga === 0)}
            away={share(away.games, (g) => g.ga === 0)}
            text={(v) => `${Math.round(v * 100)}%`}
          />
        </div>
        <Radar home={home} away={away} />
        <GoalsChart home={home} away={away} />
      </div>

      <div className="min-w-0 space-y-3">
        {pick}
        <div className="dash-card">
          <h3 className="dash-title">Forma</h3>
          {sides.map((s) => (
            <div key={s.name} className="mb-2 last:mb-0">
              <p className="mb-1 truncate text-xs text-neutral-400">{s.name}</p>
              <FormDots results={s.games.slice(0, 5).map((g) => g.result)} />
            </div>
          ))}
        </div>
        <div className="dash-card">
          <h3 className="dash-title">Mercados</h3>
          <div className="flex justify-between gap-1">
            {markets.map((m) => (
              <div key={m.label} className="flex flex-col items-center gap-1 text-center text-xs text-neutral-400">
                <Ring value={m.value * 100} size={62} color="var(--home)" />
                {m.label}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
