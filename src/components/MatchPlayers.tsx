"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { average, type PlayerGame } from "@/lib/playerStats";
import {
  MATCH_DEFAULT_MARKET,
  matchMarketRows,
  type MatchPlayerRow,
} from "@/lib/matchPlayers";

const CARD = "glass p-4";
const POS: Record<string, string> = { G: "GR", D: "DEF", M: "MÉD", F: "AVA" };
const pct = (v: number): string => `${(v * 100).toFixed(1).replace(".", ",")}%`;
const fairOdd = (fare: number | null): string =>
  fare === null ? "—" : fare.toFixed(2).replace(".", ",");
const minutesText = (v: number | null): string => (v === null ? "—" : String(Math.round(v)));
const posLabel = (p: string): string => POS[p] ?? p;

type SortKey = "rate" | "sample" | "name" | "minutes";

function SortableTh({
  label,
  active,
  dir,
  onClick,
  align = "left",
}: {
  label: string;
  active: boolean;
  dir: "asc" | "desc";
  onClick: () => void;
  align?: "left" | "right";
}) {
  return (
    <th className={`py-1.5 pr-3 font-medium ${align === "right" ? "text-right" : "text-left"}`}>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 transition hover:text-neutral-300 ${
          active ? "text-emerald-300" : "text-neutral-500"
        }`}
        title={`Ordenar por ${label.toLowerCase()}`}
      >
        {label}
        <span className="text-[9px]">{active ? (dir === "desc" ? "▼" : "▲") : "↕"}</span>
      </button>
    </th>
  );
}

export default function MatchPlayers({
  confirmed,
  players,
  stale,
  consideredEvents,
  maxGames,
  homeName,
  awayName,
}: {
  confirmed: boolean;
  players: MatchPlayerRow[];
  stale: boolean;
  consideredEvents: number;
  maxGames: number;
  homeName: string;
  awayName: string;
}) {
  const markets = useMemo(() => matchMarketRows([]), []);
  const [marketLabel, setMarketLabel] = useState(
    markets.some((m) => m.label === MATCH_DEFAULT_MARKET) ? MATCH_DEFAULT_MARKET : markets[0]?.label ?? ""
  );
  const [lastN, setLastN] = useState(10);
  const [sort, setSort] = useState<SortKey>("rate");
  const [dir, setDir] = useState<"asc" | "desc">("desc");

  const groups = useMemo(() => {
    const out: { group: string; labels: string[] }[] = [];
    for (const m of markets) {
      const g = out.find((x) => x.group === m.group);
      if (g) g.labels.push(m.label);
      else out.push({ group: m.group, labels: [m.label] });
    }
    return out;
  }, [markets]);

  const rows = useMemo(() => {
    const n = Math.min(lastN, maxGames);
    return players.map((p) => {
      const games: PlayerGame[] = p.games.slice(0, n);
      const market = matchMarketRows(games).find((m) => m.label === marketLabel) ?? null;
      const minutes = average(games, (g) => g.minutes, "game");
      return { p, games: games.length, market, minutes };
    });
  }, [players, lastN, marketLabel, maxGames]);

  const sorted = useMemo(() => {
    const flip = dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (sort === "name") return a.p.name.localeCompare(b.p.name, "pt") * flip;
      if (sort === "sample") {
        const sa = a.market?.sample ?? 0;
        const sb = b.market?.sample ?? 0;
        if (sa !== sb) return (sa - sb) * flip;
        return (b.market?.rate ?? -1) - (a.market?.rate ?? -1);
      }
      if (sort === "minutes") {
        const ma = a.minutes ?? -1;
        const mb = b.minutes ?? -1;
        if (ma !== mb) return (ma - mb) * flip;
        return a.p.name.localeCompare(b.p.name, "pt");
      }
      // Frequency: players with no sample stay at the bottom either way.
      const za = (a.market?.sample ?? 0) === 0 ? -1 : (a.market?.rate ?? 0);
      const zb = (b.market?.sample ?? 0) === 0 ? -1 : (b.market?.rate ?? 0);
      if (za !== zb) return (za - zb) * flip;
      return (b.market?.sample ?? 0) - (a.market?.sample ?? 0);
    });
  }, [rows, sort, dir]);

  const toggleSort = (key: SortKey) => {
    if (sort === key) {
      setDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSort(key);
      setDir(key === "name" ? "asc" : "desc");
    }
  };

  const sortState = (key: SortKey) => ({
    active: sort === key,
    dir,
    onClick: () => toggleSort(key),
  });

  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-emerald-300">
            Jogadores do jogo · mercados de jogador
          </h3>
          <p className="mt-0.5 text-[11px] text-neutral-500">
            {players.length} {players.length === 1 ? "titular" : "titulares"} ·{" "}
            <span className={confirmed ? "text-emerald-400" : "text-amber-300"}>
              onze {confirmed ? "confirmado" : "provável"}
            </span>
            {!confirmed && " (pode mudar até ao apito inicial)"}.
          </p>
        </div>
        {stale && (
          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300">
            SofaScore em cache (pode estar desatualizado)
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex min-w-[220px] flex-col gap-1 text-[11px] text-neutral-500">
          Mercado
          <select
            value={marketLabel}
            onChange={(e) => setMarketLabel(e.target.value)}
            className="rounded-lg border border-white/[0.09] bg-[#15181b] px-2.5 py-1.5 text-xs text-neutral-100 outline-none transition-colors focus:border-emerald-500"
          >
            {groups.map((g) => (
              <optgroup key={g.group} label={g.group}>
                {g.labels.map((label) => (
                  <option key={label} value={label}>
                    {label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1 text-[11px] text-neutral-500">
          Amostra
          <div className="flex gap-1 rounded-lg bg-white/[0.03] p-0.5">
            {[5, 10].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setLastN(n)}
                className={`rounded-md px-2.5 py-1 text-[11px] transition ${
                  lastN === n
                    ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                    : "text-neutral-500 hover:text-neutral-300"
                }`}
              >
                Últimos {n}
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
        Frequência real nos últimos {Math.min(lastN, maxGames)} jogos com ficha de cada titular (lidos até{" "}
        {consideredEvents} jogos do SofaScore; quem não jogou ou não tinha ficha fica fora, não conta como zero).
        Cartões usam só os jogos com feed de incidentes. Odd justa = 1 ÷ frequência — não é odd de casa de
        apostas. Clica no nome para abrir a análise completa.
      </p>

      {sorted.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500">Sem titulares disponíveis para este jogo.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-[11px] uppercase tracking-wide text-neutral-500">
              <tr className="border-b border-white/[0.06]">
                <SortableTh label="Jogador" {...sortState("name")} />
                <th className="py-1.5 pr-3 font-medium">Equipa</th>
                <th className="py-1.5 pr-3 font-medium">Pos.</th>
                <SortableTh label="Min. médios" {...sortState("minutes")} align="right" />
                <SortableTh label="Frequência" {...sortState("rate")} align="right" />
                <th className="py-1.5 pr-3 text-right font-medium">Odd justa</th>
                <SortableTh label="Amostra" {...sortState("sample")} align="right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {sorted.map(({ p, market, games, minutes }) => {
                const sample = market?.sample ?? 0;
                const hits = market?.hits ?? 0;
                const rate = market?.rate ?? 0;
                const fragile = sample > 0 && sample < 5;
                const href = `/estatisticas/jogador?link=${encodeURIComponent(
                  `https://www.sofascore.com/player/${p.id}`
                )}`;
                return (
                  <tr key={`${p.isHome ? "h" : "a"}-${p.id}`} className={fragile ? "text-neutral-500" : ""}>
                    <td className="py-1.5 pr-3">
                      <Link
                        href={href}
                        className="font-medium text-neutral-100 transition hover:text-emerald-300 hover:underline"
                        title="Abrir análise completa deste jogador"
                      >
                        {p.jersey && <span className="mr-1.5 text-[10px] text-neutral-600">#{p.jersey}</span>}
                        {p.name}
                      </Link>
                    </td>
                    <td className="py-1.5 pr-3">
                      <span
                        className={`mr-1.5 inline-block rounded px-1 py-0.5 text-[9px] font-semibold ${
                          p.isHome
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-sky-500/15 text-sky-300"
                        }`}
                      >
                        {p.isHome ? "C" : "F"}
                      </span>
                      <span className="text-xs text-neutral-400">
                        {p.isHome ? homeName : awayName}
                      </span>
                    </td>
                    <td className="py-1.5 pr-3 text-xs text-neutral-500">{posLabel(p.position)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-neutral-300">
                      {minutesText(minutes)}
                    </td>
                    <td className="py-1.5 pr-3 text-right font-medium tabular-nums text-neutral-100">
                      {sample > 0 ? pct(rate) : "—"}
                      {fragile && (
                        <span className="ml-1.5 rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-semibold text-amber-300">
                          frágil
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-neutral-400">
                      {sample > 0 ? fairOdd(market?.fair ?? null) : "—"}
                    </td>
                    <td className="py-1.5 text-right tabular-nums text-neutral-400">
                      {sample > 0 ? (
                        <>
                          {hits}/{sample}
                          <span className="ml-1 text-[10px] text-neutral-600">jogos</span>
                        </>
                      ) : (
                        <span title="Sem dados deste mercado nos jogos lidos">—</span>
                      )}
                      {games === 0 && <span className="ml-1 text-[10px] text-neutral-600">sem ficha</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
