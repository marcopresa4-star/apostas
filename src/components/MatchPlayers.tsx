"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  average,
  averageNullable,
  filterPlayerGames,
  goalkeeperSample,
  type PlayerGame,
} from "@/lib/playerStats";
import {
  MATCH_DEFAULT_MARKET,
  MATCH_GK_DEFAULT_MARKET,
  bookOddValue,
  matchGoalkeeperMarketRows,
  matchMarketRows,
  parseBookOdd,
  type MatchPlayerRow,
} from "@/lib/matchPlayers";

const CARD = "glass p-4";
const POS: Record<string, string> = { G: "GR", D: "DEF", M: "MÉD", F: "AVA" };
const pct = (v: number): string => `${(v * 100).toFixed(1).replace(".", ",")}%`;
const fairOdd = (fare: number | null): string =>
  fare === null ? "—" : fare.toFixed(2).replace(".", ",");
const evText = (ev: number): string => `${ev > 0 ? "+" : ""}${(ev * 100).toFixed(1).replace(".", ",")}%`;
const minutesText = (v: number | null): string => (v === null ? "—" : String(Math.round(v)));
const avgText = (v: number | null): string => (v === null ? "—" : v.toFixed(1).replace(".", ","));
const posLabel = (p: string): string => POS[p] ?? p;

type SortKey = "rate" | "sample" | "name" | "minutes" | "value";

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

function ToggleGroup<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1 text-[11px] text-neutral-500">
      {label}
      <div className="flex flex-wrap gap-1 rounded-lg bg-white/[0.03] p-0.5">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            title={o.title}
            onClick={() => onChange(o.value)}
            className={`rounded-md px-2.5 py-1 text-[11px] transition ${
              value === o.value
                ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                : "text-neutral-500 hover:text-neutral-300"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function MatchPlayers({
  confirmed,
  players,
  stale,
  consideredEvents,
  maxGames,
  mainTournamentId,
  mainTournamentName,
  homeName,
  awayName,
}: {
  confirmed: boolean;
  players: MatchPlayerRow[];
  stale: boolean;
  consideredEvents: number;
  maxGames: number;
  mainTournamentId: number | null;
  mainTournamentName: string | null;
  homeName: string;
  awayName: string;
}) {
  const hasKeepers = useMemo(() => players.some((p) => p.position === "G"), [players]);
  const [role, setRole] = useState<"field" | "gk">("field");
  const isGkMode = role === "gk" && hasKeepers;
  const markets = useMemo(
    () => (isGkMode ? matchGoalkeeperMarketRows([]) : matchMarketRows([])),
    [isGkMode]
  );
  const [marketLabel, setMarketLabel] = useState(
    markets.some((m) => m.label === MATCH_DEFAULT_MARKET) ? MATCH_DEFAULT_MARKET : markets[0]?.label ?? ""
  );
  const [lastN, setLastN] = useState(10);
  const [venue, setVenue] = useState<"all" | "home" | "away">("all");
  const [competition, setCompetition] = useState<"all" | "main">("all");
  const [bookOdds, setBookOdds] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<SortKey>("rate");
  const [dir, setDir] = useState<"asc" | "desc">("desc");

  const hasCompetition = mainTournamentId !== null;
  const activeCompetition = hasCompetition && competition === "main" ? "main" : "all";
  const n = Math.min(lastN, maxGames);

  const changeRole = (next: "field" | "gk") => {
    setRole(next);
    setMarketLabel(next === "gk" ? MATCH_GK_DEFAULT_MARKET : MATCH_DEFAULT_MARKET);
  };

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
    return players
      .filter((p) => (isGkMode ? p.position === "G" : p.position !== "G"))
      .map((p) => {
        const games: PlayerGame[] = filterPlayerGames(p.games, {
          lastN: n,
          venue,
          competition: activeCompetition,
          mainTournamentId,
        });
        const marketRows = isGkMode ? matchGoalkeeperMarketRows(games) : matchMarketRows(games);
        const market = marketRows.find((m) => m.label === marketLabel) ?? null;
        const minutes = average(games, (g) => g.minutes, "game");
        const keeperGames = goalkeeperSample(games);
        const cleanGames = keeperGames.filter((g) => g.goalsConceded === 0);
        const savesAvg = averageNullable(keeperGames, (g) => g.saves, "game");
        const concededAvg = averageNullable(keeperGames, (g) => g.goalsConceded, "game");
        const key = `${role}|${marketLabel}|${p.id}`;
        const rawOdd = bookOdds[key] ?? "";
        const odd = parseBookOdd(rawOdd);
        const value = bookOddValue(market?.rate ?? 0, market?.sample ?? 0, odd);
        return {
          p,
          gameCount: games.length,
          keeperSample: keeperGames.length,
          cleanRate: keeperGames.length > 0 ? cleanGames.length / keeperGames.length : null,
          savesAvg,
          concededAvg,
          market,
          minutes,
          key,
          rawOdd,
          odd,
          value,
        };
      });
  }, [
    players,
    isGkMode,
    role,
    n,
    venue,
    activeCompetition,
    mainTournamentId,
    marketLabel,
    bookOdds,
  ]);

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
      if (sort === "value") {
        const va = a.value?.ev ?? null;
        const vb = b.value?.ev ?? null;
        if (va === null && vb === null) return a.p.name.localeCompare(b.p.name, "pt");
        if (va === null) return 1;
        if (vb === null) return -1;
        if (va !== vb) return (va - vb) * flip;
        return (b.market?.sample ?? 0) - (a.market?.sample ?? 0);
      }
      // Frequency: players with no sample stay at the bottom either way.
      const za = (a.market?.sample ?? 0) === 0 ? -1 : (a.market?.rate ?? 0);
      const zb = (b.market?.sample ?? 0) === 0 ? -1 : (b.market?.rate ?? 0);
      if (za !== zb) return (za - zb) * flip;
      return (b.market?.sample ?? 0) - (a.market?.sample ?? 0);
    });
  }, [rows, sort, dir]);

  const positiveValues = rows.filter((r) => r.value !== null && r.value.ev > 0).length;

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
            {isGkMode
              ? `${rows.length} ${rows.length === 1 ? "guarda-redes titular" : "guarda-redes titulares"}`
              : `${rows.length} ${rows.length === 1 ? "jogador de campo" : "jogadores de campo"}`}{" "}
            ·{" "}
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
        {hasKeepers && (
          <ToggleGroup
            label="Posição"
            value={role}
            onChange={changeRole}
            options={[
              { value: "field", label: "Jogadores de campo" },
              { value: "gk", label: "Guarda-redes" },
            ]}
          />
        )}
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
        <ToggleGroup
          label="Amostra"
          value={lastN}
          onChange={setLastN}
          options={[5, 10, 15, 20].map((v) => ({ value: v, label: `Últimos ${v}` }))}
        />
        <ToggleGroup
          label="Casa/Fora"
          value={venue}
          onChange={setVenue}
          options={[
            { value: "all", label: "Todos" },
            { value: "home", label: "Casa" },
            { value: "away", label: "Fora" },
          ]}
        />
        {hasCompetition && (
          <ToggleGroup
            label="Competição"
            value={competition}
            onChange={setCompetition}
            options={[
              { value: "all", label: "Todas" },
              {
                value: "main",
                label: mainTournamentName ? `Só ${mainTournamentName}` : "Só esta competição",
                title: mainTournamentName ?? undefined,
              },
            ]}
          />
        )}
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
        {isGkMode
          ? "Mercados próprios de guarda-redes (defesas, golos sofridos, jogos sem sofrer, penalties, saídas e socos). "
          : "Mercados de jogador de campo (faltas, remates, cartões); os guarda-redes têm separador próprio. "}
        Frequência real nos últimos {n} jogos com ficha
        {venue !== "all" && ` (${venue === "home" ? "em casa" : "fora"})`}
        {activeCompetition === "main" && mainTournamentName && ` (${mainTournamentName})`} — lidos até{" "}
        {consideredEvents} jogos do SofaScore; quem não jogou ou não tinha ficha fica fora, não conta como
        zero. {isGkMode ? "Defesas/jogo e golos sofridos/jogo contam só jogos com ficha de guarda-redes." : "Cartões usam só os jogos com feed de incidentes."} Odd justa = 1 ÷ frequência. Escreve a odd da
        casa em «Odd casa» para ver o valor (EV = frequência × odd − 1; verde = positivo). Clica no nome para
        abrir a análise completa.
        {positiveValues > 0 && (
          <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300">
            {positiveValues} com valor positivo
          </span>
        )}
      </p>

      {sorted.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500">
          {isGkMode
            ? "Sem guarda-redes titulares disponíveis para este jogo."
            : "Sem jogadores de campo disponíveis para este jogo."}
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className={`w-full text-left text-sm ${isGkMode ? "min-w-[1050px]" : "min-w-[900px]"}`}>
            <thead className="text-[11px] uppercase tracking-wide text-neutral-500">
              <tr className="border-b border-white/[0.06]">
                <SortableTh label="Jogador" {...sortState("name")} />
                <th className="py-1.5 pr-3 font-medium">Equipa</th>
                <th className="py-1.5 pr-3 font-medium">Pos.</th>
                {isGkMode && <th className="py-1.5 pr-3 text-right font-medium">Defesas/j</th>}
                {isGkMode && <th className="py-1.5 pr-3 text-right font-medium">Sofridos/j</th>}
                {isGkMode && <th className="py-1.5 pr-3 text-right font-medium">Sem sofrer</th>}
                <SortableTh label="Min. médios" {...sortState("minutes")} align="right" />
                <SortableTh label="Frequência" {...sortState("rate")} align="right" />
                <th className="py-1.5 pr-3 text-right font-medium">Odd justa</th>
                <th className="py-1.5 pr-3 text-right font-medium">Odd casa</th>
                <SortableTh label="Valor" {...sortState("value")} align="right" />
                <SortableTh label="Amostra" {...sortState("sample")} align="right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {sorted.map(
                ({
                  p,
                  market,
                  gameCount,
                  keeperSample,
                  cleanRate,
                  savesAvg,
                  concededAvg,
                  minutes,
                  key,
                  rawOdd,
                  odd,
                  value,
                }) => {
                const sample = market?.sample ?? 0;
                const hits = market?.hits ?? 0;
                const rate = market?.rate ?? 0;
                const fragile = sample > 0 && sample < 5;
                const href = `/estatisticas/jogador?link=${encodeURIComponent(
                  `https://www.sofascore.com/player/${p.id}`
                )}`;
                const invalidOdd = rawOdd.trim() !== "" && odd === null;
                const valueTitle =
                  value && odd
                    ? `Probabilidade implícita ${pct(1 / odd)} vs frequência ${pct(rate)} · EV ${evText(value.ev)} por 1€`
                    : undefined;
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
                    {isGkMode && (
                      <td className="py-1.5 pr-3 text-right tabular-nums text-neutral-300">
                        {keeperSample > 0 ? avgText(savesAvg) : "—"}
                      </td>
                    )}
                    {isGkMode && (
                      <td className="py-1.5 pr-3 text-right tabular-nums text-neutral-300">
                        {keeperSample > 0 ? avgText(concededAvg) : "—"}
                      </td>
                    )}
                    {isGkMode && (
                      <td className="py-1.5 pr-3 text-right tabular-nums text-neutral-300">
                        {cleanRate === null ? "—" : pct(cleanRate)}
                      </td>
                    )}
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
                    <td className="py-1.5 pr-3 text-right">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="—"
                        value={rawOdd}
                        onChange={(e) =>
                          setBookOdds((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        aria-label={`Odd da casa para ${p.name}`}
                        title={invalidOdd ? "Odd inválida (tem de ser maior que 1)" : undefined}
                        className={`w-16 rounded border bg-white/[0.04] px-1.5 py-0.5 text-right text-xs tabular-nums text-neutral-100 outline-none transition-colors focus:border-emerald-500 ${
                          invalidOdd ? "border-amber-500/60" : "border-white/[0.09]"
                        }`}
                      />
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums" title={valueTitle}>
                      {value ? (
                        <span
                          className={
                            value.ev > 0
                              ? "font-semibold text-emerald-300"
                              : value.ev < 0
                                ? "text-rose-300"
                                : "text-neutral-400"
                          }
                        >
                          {evText(value.ev)}
                        </span>
                      ) : (
                        <span className="text-neutral-600">—</span>
                      )}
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
                      {gameCount === 0 && (
                        <span className="ml-1 text-[10px] text-neutral-600">
                          {p.games.length === 0 ? "sem ficha" : "sem jogos no filtro"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
                }
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
