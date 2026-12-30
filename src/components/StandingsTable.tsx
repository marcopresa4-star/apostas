"use client";

import { useEffect, useState } from "react";
import { Crest, Sparkline } from "./ui";
import type { Rating } from "@/lib/standings";
import type { FormGame, StandingRow } from "@/lib/standings";

const num = (n: number) => n.toFixed(2).replace(".", ",");
const CHIP = { V: "form-dot-v", E: "form-dot-e", D: "form-dot-d" } as const;

// Attack above 1 is good, defence below 1 is good (it is what the team concedes).
const attackColor = (a: number) => (a >= 1.1 ? "text-emerald-400" : a <= 0.9 ? "text-red-400" : "text-neutral-300");
const defenseColor = (d: number) => (d <= 0.9 ? "text-emerald-400" : d >= 1.1 ? "text-red-400" : "text-neutral-300");

// Running points over the last games (oldest first), for the trend line.
const trend = (form: FormGame[]): number[] => {
  let pts = 0;
  return [0, ...[...form].sort((a, b) => a.date.localeCompare(b.date)).map((g) => (pts += g.result === "V" ? 3 : g.result === "E" ? 1 : 0))];
};

const shortDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString("pt-PT", { day: "2-digit", month: "2-digit", year: "2-digit" });

// One result chip; hovering it spells the game out, the home team first (like the
// chips of the team cards). The first rows open it below the chip and the others
// above, so the table's own scroll box never cuts it.
function FormChip({ game, team, below }: { game: FormGame; team: string; below: boolean }) {
  return (
    <span className="group relative">
      <span
        tabIndex={0}
        className={`form-dot cursor-help outline-none ${CHIP[game.result]}`}
      >
        {game.result}
      </span>
      <span
        role="tooltip"
        className={`pointer-events-none absolute left-0 z-30 hidden w-max max-w-[18rem] rounded-lg border border-white/[0.09] bg-[var(--surface)] px-3 py-2 text-left shadow-xl group-focus-within:block group-hover:block ${
          below ? "top-full mt-1.5" : "bottom-full mb-1.5"
        }`}
      >
        <span className="block text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
          {shortDate(game.date)} · {game.home ? "em casa" : "fora"}
        </span>
        <span className="block whitespace-nowrap text-xs text-neutral-200">
          {game.home ? team : game.opponent}{" "}
          <span className="font-bold text-neutral-100">{game.home ? `${game.gf}–${game.ga}` : `${game.ga}–${game.gf}`}</span>{" "}
          {game.home ? game.opponent : team}
        </span>
      </span>
    </span>
  );
}

const MY_TEAM_KEY = "apostas:myTeam";

export interface StandingsLine {
  standing: StandingRow;
  rating: Rating;
}

// The season's table with each team's attack, defence and overall strength. The
// two teams of a game being looked at can be `highlight`ed (home in green, away in
// blue, the colours of the chances above them).
export default function StandingsTable({
  lines,
  highlight,
}: {
  lines: StandingsLine[];
  highlight?: { home: string; away: string };
}) {
  const best = (score: (l: StandingsLine) => number) =>
    lines.reduce<StandingsLine | null>((top, l) => (top === null || score(l) > score(top) ? l : top), null);
  const maxPoints = Math.max(1, ...lines.map((l) => l.standing.points));
  const leader = lines[0];
  const attack = best((l) => l.rating.attack);
  const defence = best((l) => -l.rating.defense);
  const strongest = best((l) => l.rating.goalDiff);
  const kpis = [
    leader && { label: "Líder", team: leader.standing.team, text: `${leader.standing.points} pontos` },
    attack && { label: "Melhor ataque", team: attack.standing.team, text: `${num(attack.rating.attack)} × a média` },
    defence && { label: "Melhor defesa", team: defence.standing.team, text: `${num(defence.rating.defense)} × a média` },
    strongest && { label: "Mais forte", team: strongest.standing.team, text: `${strongest.rating.goalDiff > 0 ? "+" : ""}${num(strongest.rating.goalDiff)} golos por jogo` },
  ].filter((k) => !!k);

  // The person's own team, remembered in this browser: a click on the name.
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => {
    const first = setTimeout(() => {
      try {
        setMine(window.localStorage.getItem(MY_TEAM_KEY));
      } catch {
        // Private mode: nothing remembered.
      }
    }, 0);
    return () => clearTimeout(first);
  }, []);
  const pick = (team: string) => {
    const next = mine === team ? null : team;
    setMine(next);
    try {
      if (next) window.localStorage.setItem(MY_TEAM_KEY, next);
      else window.localStorage.removeItem(MY_TEAM_KEY);
    } catch {
      // Private mode: it lasts until the page closes.
    }
  };

  // Positions only: which places give Europe or go down differs per league.
  const zoned = lines.length >= 12;

  return (
    <>
    <div className="kpi-row">
      {kpis.map((k) => (
        <div key={k.label} className="kpi">
          <small>{k.label}</small>
          <b>{k.team}</b>
          <span>{k.text}</span>
        </div>
      ))}
    </div>
    <div className="overflow-x-auto glass">
      <table className="standings w-full min-w-[52rem] text-sm">
        <thead>
          <tr className="border-b border-white/[0.07] text-[11px] uppercase tracking-wide text-neutral-500">
            <th className="px-2 py-2 text-left font-semibold">#</th>
            <th className="px-2 py-2 text-left font-semibold">Equipa</th>
            <th className="px-2 py-2 text-right font-semibold">J</th>
            <th className="px-2 py-2 text-right font-semibold">V</th>
            <th className="px-2 py-2 text-right font-semibold">E</th>
            <th className="px-2 py-2 text-right font-semibold">D</th>
            <th className="px-2 py-2 text-right font-semibold">Golos</th>
            <th className="px-2 py-2 text-right font-semibold">DG</th>
            <th className="px-2 py-2 text-right font-semibold">Pts</th>
            <th className="px-2 py-2 text-left font-semibold">Forma</th>
            <th className="px-2 py-2 text-left font-semibold" title="Pontos acumulados nos últimos jogos">Tendência</th>
            <th className="px-2 py-2 text-right font-semibold" title="Golos que marca, contra a média da liga (1,00)">
              Ataque
            </th>
            <th className="px-2 py-2 text-right font-semibold" title="Golos que sofre, contra a média da liga (1,00): menos é melhor">
              Defesa
            </th>
            <th className="px-2 py-2 text-right font-semibold" title="Diferença de golos esperada por jogo contra uma equipa média">
              Força
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05]">
          {lines.map(({ standing: s, rating: r }, i) => {
            const side = highlight?.home === s.team ? "home" : highlight?.away === s.team ? "away" : null;
            return (
            <tr
              key={s.team}
              data-zone={!zoned ? undefined : i < 4 ? "top" : i >= lines.length - 3 ? "bottom" : undefined}
              data-mine={mine === s.team || undefined}
              className={
                side === "home"
                  ? "bg-emerald-500/15 shadow-[inset_3px_0_0_0_var(--color-emerald-500)]"
                  : side === "away"
                    ? "bg-sky-500/15 shadow-[inset_3px_0_0_0_var(--color-sky-500)]"
                    : ""
              }
            >
              <td className="px-2 py-2" data-zone={!zoned ? undefined : i < 4 ? "top" : i >= lines.length - 3 ? "bottom" : undefined}>
                <span className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold ${i === 0 ? "bg-amber-400/20 text-amber-300" : i === 1 ? "bg-neutral-300/15 text-neutral-200" : i === 2 ? "bg-orange-500/15 text-orange-300" : "text-neutral-500"}`}>
                  {i + 1}
                </span>
              </td>
              <td className="whitespace-nowrap px-2 py-2 font-medium text-neutral-100">
                <span className="mr-2 inline-block align-middle">
                  <Crest name={s.team} size={30} />
                </span>
                <button type="button" onClick={() => pick(s.team)} aria-pressed={mine === s.team} title={mine === s.team ? "Deixar de destacar" : "Destacar como a minha equipa"} className="team-pick">
                  {s.team}
                </button>
                {side && (
                  <span
                    className={`ml-2 rounded px-1 text-[9px] font-semibold uppercase ${
                      side === "home" ? "bg-emerald-950 text-emerald-300" : "bg-sky-950 text-sky-300"
                    }`}
                  >
                    {side === "home" ? "casa" : "fora"}
                  </span>
                )}
              </td>
              <td className="px-2 py-2 text-right text-neutral-300">{s.played}</td>
              <td className="px-2 py-2 text-right text-neutral-300">{s.wins}</td>
              <td className="px-2 py-2 text-right text-neutral-300">{s.draws}</td>
              <td className="px-2 py-2 text-right text-neutral-300">{s.losses}</td>
              <td className="px-2 py-2 text-right text-neutral-400">
                {s.gf}:{s.ga}
              </td>
              <td className="px-2 py-2 text-right text-neutral-300">{s.gd > 0 ? `+${s.gd}` : s.gd}</td>
              <td className="px-2 py-2 text-right text-base font-extrabold text-neutral-100">
                {s.points}
                <span className="points-bar" aria-hidden>
                  <i style={{ width: `${(s.points / maxPoints) * 100}%` }} />
                </span>
              </td>
              <td className="px-2 py-2">
                <div className="flex gap-1">
                  {s.form.map((game) => (
                    <FormChip key={`${game.date}-${game.opponent}`} game={game} team={s.team} below={i < 4} />
                  ))}
                </div>
              </td>
              <td className="px-2 py-2">
                <Sparkline values={trend(s.form)} />
              </td>
              <td className={`px-2 py-2 text-right font-medium ${attackColor(r.attack)}`}>{num(r.attack)}</td>
              <td className={`px-2 py-2 text-right font-medium ${defenseColor(r.defense)}`}>{num(r.defense)}</td>
              <td
                className={`px-2 py-2 text-right font-semibold ${r.goalDiff >= 0.2 ? "text-emerald-400" : r.goalDiff <= -0.2 ? "text-red-400" : "text-neutral-300"}`}
              >
                {r.goalDiff > 0 ? "+" : ""}
                {num(r.goalDiff)}
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    {zoned && (
      <p className="zone-key">
        <span data-zone="top">4 primeiros</span>
        <span data-zone="bottom">3 últimos</span>
        <em>Clica numa equipa para a destacar como tua.</em>
      </p>
    )}
    </>
  );
}
