"use client";

import Link from "next/link";
import { useState } from "react";
import { PeekPanel } from "@/components/GamePeek";
import DayRadar from "@/components/DayRadar";
import { Crest, FormDots, LeagueCrest } from "@/components/ui";

export interface TodayGame {
  key: string;
  href: string;
  time: string;
  league: string;
  home: string;
  away: string;
  cells: Record<string, number>;
  formH: ("V" | "E" | "D")[];
  formA: ("V" | "E" | "D")[];
}

const MARKETS: [string, string][] = [
  ["o15", "Mais de 1,5 golos"],
  ["o25", "Mais de 2,5 golos"],
  ["btts", "Ambas marcam"],
  ["ht05", "Golo na 1.ª parte"],
  ["h2p", "Golo nas 2 partes"],
];

const pct = (p: number): string => `${Math.round(p * 100)}%`;

// Today's games: filter by league, and a side panel to peek at one.
export default function TodayList({ games }: { games: TodayGame[] }) {
  const [league, setLeague] = useState("");
  const [radar, setRadar] = useState(false);
  const [open, setOpen] = useState<TodayGame | null>(null);
  const leagues = [...new Set(games.map((g) => g.league))];
  const shown = league ? games.filter((g) => g.league === league) : games;

  return (
    <section className="t-list dash-card">
      <h3 className="dash-title flex items-center justify-between gap-2">
        Jogos de hoje · {shown.length}
        <span className="radar-switch" role="group" aria-label="Como ver os jogos">
          <button type="button" aria-pressed={!radar} onClick={() => setRadar(false)}>
            Lista
          </button>
          <button type="button" aria-pressed={radar} onClick={() => setRadar(true)}>
            Radar
          </button>
        </span>
        <Link href="/estatisticas/jogos-dia" className="text-xs font-semibold text-emerald-400">
          Ver tudo
        </Link>
      </h3>
      {leagues.length > 1 && (
        <div className="league-chips">
          {["", ...leagues].map((l) => (
            <button key={l} type="button" aria-pressed={league === l} onClick={() => setLeague(l)}>
              {l && <LeagueCrest league={l} size={14} />}
              {l || "Todas"}
            </button>
          ))}
        </div>
      )}
      {radar && <DayRadar games={shown} onOpen={setOpen} />}
      <div className="day-list hj-list" hidden={radar}>
        {shown.map((g) => {
          const best = Math.max(g.cells.h, g.cells.d, g.cells.a);
          return (
            <button key={g.key} type="button" onClick={() => setOpen(g)} title={g.league}>
              <time>{g.time}</time>
              {(
                [
                  ["home", g.home, g.formH],
                  ["away", g.away, g.formA],
                ] as const
              ).map(([side, team, form]) => (
                <span key={side} className={`hj-team ${side}`}>
                  <Crest name={team} size={30} />
                  <span>
                    <b>{team}</b>
                    <FormDots results={[...form]} />
                  </span>
                </span>
              ))}
              <span className="hj-odds">
                {(
                  [
                    ["1", g.cells.h],
                    ["X", g.cells.d],
                    ["2", g.cells.a],
                  ] as const
                ).map(([label, p]) => (
                  <span key={label} className={p === best ? "best" : ""}>
                    <small>{label}</small>
                    {pct(p)}
                  </span>
                ))}
              </span>
              <span className="hj-markets">
                <span>
                  <small>+2,5</small>
                  {pct(g.cells.o25 ?? 0)}
                </span>
                <span>
                  <small>AM</small>
                  {pct(g.cells.btts ?? 0)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {open && (
        <PeekPanel
          onClose={() => setOpen(null)}
          data={{
            title: `${open.time} · ${open.league}`,
            teams: [
              { name: open.home, form: open.formH, value: pct(open.cells.h), label: "Casa" },
              { name: open.away, form: open.formA, value: pct(open.cells.a), label: "Fora" },
            ],
            bar: { h: open.cells.h, d: open.cells.d, a: open.cells.a },
            rows: [["Empate", open.cells.d] as const, ...MARKETS.map(([k, l]) => [l, open.cells[k] ?? 0] as const)].map(
              ([label, p]) => ({ label, value: pct(p) })
            ),
            href: open.href,
            hrefLabel: "Abrir análise completa",
          }}
        />
      )}
    </section>
  );
}
