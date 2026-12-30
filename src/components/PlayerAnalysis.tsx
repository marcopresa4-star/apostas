"use client";

import { useMemo, useState } from "react";
import {
  average,
  averageNullable,
  cardSample,
  filterPlayerGames,
  goalkeeperMarkets,
  goalkeeperSample,
  playerMarkets,
  savePercentage,
  shotmapSample,
  type PlayerGame,
  type PlayerInfo,
  type PlayerSeasonSummary,
} from "@/lib/playerStats";

const CARD_GLASS = "glass p-4";
const POSITION: Record<string, string> = {
  G: "Guarda-redes",
  D: "Defesa",
  M: "Médio",
  F: "Avançado",
};
const FOOT: Record<string, string> = {
  Left: "pé esquerdo",
  Right: "pé direito",
  Both: "ambos os pés",
};

const n2 = (v: number): string => v.toFixed(2).replace(".", ",");
const n1 = (v: number): string => v.toFixed(1).replace(".", ",");
const pct = (v: number): string => `${(v * 100).toFixed(1).replace(".", ",")}%`;
const odd = (v: number): string => (v > 0 ? (1 / v).toFixed(2).replace(".", ",") : "—");
const sum = (games: PlayerGame[], pick: (g: PlayerGame) => number): number =>
  games.reduce((n, g) => n + pick(g), 0);
const sumNullable = (games: PlayerGame[], pick: (g: PlayerGame) => number | null): number =>
  games.reduce((n, g) => n + (pick(g) ?? 0), 0);

function ageOf(ts: number | null): number | null {
  if (ts === null) return null;
  const d = new Date(ts * 1000);
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age >= 0 && age < 70 ? age : null;
}

function Toggle<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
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
  );
}

function StatCard({
  label,
  value,
  hint,
  suffix,
}: {
  label: string;
  value: string;
  hint?: string;
  suffix?: string;
}) {
  return (
    <div className="stat-box p-3">
      <p className="text-[10px] uppercase tracking-wide text-neutral-500">{label}</p>
      <p className="mt-1 font-display text-xl font-bold tabular-nums text-neutral-100">
        {value}
        {suffix && <span className="ml-1 text-[10px] font-normal text-neutral-500">{suffix}</span>}
      </p>
      {hint && <p className="mt-0.5 text-[10px] text-neutral-500">{hint}</p>}
    </div>
  );
}

export default function PlayerAnalysis({
  info,
  season,
  games,
  considered,
  missingSheet,
  didNotPlay,
  stale,
}: {
  info: PlayerInfo;
  season: PlayerSeasonSummary | null;
  games: PlayerGame[];
  considered: number;
  missingSheet: number;
  didNotPlay: number;
  stale: boolean;
}) {
  const [lastN, setLastN] = useState(10);
  const [venue, setVenue] = useState<"all" | "home" | "away">("all");
  const [competition, setCompetition] = useState<"all" | "main">("all");
  const [mode, setMode] = useState<"game" | "90">("game");

  const mainId = info.mainTournamentId;
  const hasMain = mainId !== null && games.some((g) => g.tournamentId === mainId);
  const selected = useMemo(
    () =>
      filterPlayerGames(games, {
        lastN,
        venue,
        competition: competition === "main" && hasMain ? "main" : "all",
        mainTournamentId: mainId,
      }),
    [games, lastN, venue, competition, hasMain, mainId]
  );
  const sample = selected.length;
  const minutes = sum(selected, (g) => g.minutes);
  const shotGames = shotmapSample(selected);
  const xgGames = selected.filter((g) => g.xg !== null);
  const cardGames = cardSample(selected);
  const isGK = info.position === "G";
  const gkGames = goalkeeperSample(selected);
  const markets = useMemo(
    () => (isGK ? goalkeeperMarkets(selected) : playerMarkets(selected)),
    [selected, isGK]
  );
  const modeLabel = mode === "game" ? "/jogo" : "/90";
  const per = (gamesList: PlayerGame[], pick: (g: PlayerGame) => number): number | null =>
    average(gamesList, pick, mode);
  const perNullable = (gamesList: PlayerGame[], pick: (g: PlayerGame) => number | null): number | null =>
    averageNullable(gamesList, pick, mode);
  const valueOrDash = (v: number | null): string => (v === null ? "—" : n2(v));

  const age = ageOf(info.birthTimestamp);
  const detailPos = info.positions.filter((p) => p !== info.position).join(", ");
  const posLabel = POSITION[info.position] ?? info.position;
  const footLabel = info.preferredFoot ? FOOT[info.preferredFoot] ?? info.preferredFoot : null;
  const cleanSheets = gkGames.filter((g) => g.goalsConceded === 0).length;
  const cleanRate = gkGames.length > 0 ? cleanSheets / gkGames.length : null;
  const savePct = savePercentage(gkGames);
  const goalsPreventedTotal = sumNullable(gkGames, (g) => g.goalsPrevented);

  const fieldCards: { label: string; value: number | null; hint: string }[] = [
    {
      label: "Faltas cometidas",
      value: per(selected, (g) => g.fouls),
      hint: `${sum(selected, (g) => g.fouls)} no total`,
    },
    {
      label: "Faltas sofridas",
      value: per(selected, (g) => g.wasFouled),
      hint: `${sum(selected, (g) => g.wasFouled)} no total`,
    },
    {
      label: "Remates",
      value: per(selected, (g) => g.shots),
      hint: `${sum(selected, (g) => g.shots)} no total`,
    },
    {
      label: "Remates à baliza",
      value: per(selected, (g) => g.shotsOnTarget),
      hint: `${sum(selected, (g) => g.shotsOnTarget)} no total`,
    },
    {
      label: "Pé esquerdo",
      value: perNullable(shotGames, (g) => g.leftFoot),
      hint: shotGames.length > 0 ? `${sumNullable(shotGames, (g) => g.leftFoot)} em ${shotGames.length}J` : "sem shotmap",
    },
    {
      label: "Pé direito",
      value: perNullable(shotGames, (g) => g.rightFoot),
      hint: shotGames.length > 0 ? `${sumNullable(shotGames, (g) => g.rightFoot)} em ${shotGames.length}J` : "sem shotmap",
    },
    {
      label: "Cabeça",
      value: perNullable(shotGames, (g) => g.head),
      hint: shotGames.length > 0 ? `${sumNullable(shotGames, (g) => g.head)} em ${shotGames.length}J` : "sem shotmap",
    },
    {
      label: "xG",
      value: perNullable(shotGames, (g) => g.xg),
      hint:
        xgGames.length > 0
          ? `${n2(sumNullable(xgGames, (g) => g.xg))} em ${xgGames.length}J`
          : "sem xG",
    },
  ];

  const keeperCards: { label: string; value: number | null; hint: string }[] = [
    {
      label: "Defesas",
      value: perNullable(gkGames, (g) => g.saves),
      hint: gkGames.length > 0 ? `${sumNullable(gkGames, (g) => g.saves)} em ${gkGames.length}J` : "sem ficha de GR",
    },
    {
      label: "Golos sofridos",
      value: perNullable(gkGames, (g) => g.goalsConceded),
      hint: gkGames.length > 0 ? `${sumNullable(gkGames, (g) => g.goalsConceded)} em ${gkGames.length}J` : "sem ficha de GR",
    },
    {
      label: "Jogos sem sofrer",
      value: cleanRate === null ? null : cleanRate * 100,
      hint: gkGames.length > 0 ? `${cleanSheets} em ${gkGames.length}J` : "sem ficha de GR",
    },
    {
      label: "% defesas",
      value: savePct === null ? null : savePct * 100,
      hint: "defesas ÷ remates à baliza",
    },
    {
      label: "Defesas de penalty",
      value: gkGames.length > 0 ? sumNullable(gkGames, (g) => g.penaltySave) : null,
      hint: gkGames.length > 0 ? `${sumNullable(gkGames, (g) => g.penaltyFaced)} penalties enfrentados` : "sem ficha de GR",
    },
    {
      label: "Saídas em cruzamento",
      value: perNullable(gkGames, (g) => g.highClaims),
      hint: gkGames.length > 0 ? `${sumNullable(gkGames, (g) => g.highClaims)} em ${gkGames.length}J` : "sem ficha de GR",
    },
    {
      label: "Socos",
      value: perNullable(gkGames, (g) => g.punches),
      hint: gkGames.length > 0 ? `${sumNullable(gkGames, (g) => g.punches)} em ${gkGames.length}J` : "sem ficha de GR",
    },
    {
      label: "Golos evitados",
      value: perNullable(gkGames, (g) => g.goalsPrevented),
      hint: gkGames.length > 0 ? `${n2(goalsPreventedTotal)} em ${gkGames.length}J` : "sem ficha de GR",
    },
  ];

  // Percent cards store 0-100; plain averages keep one decimal.
  const cardText = (i: number, v: number | null): string => {
    if (v === null) return "—";
    const label = keeperCards[i]?.label;
    if (label === "Jogos sem sofrer" || label === "% defesas") return pct(v / 100);
    if (label === "Defesas de penalty") return String(Math.round(v));
    return n2(v);
  };
  const cards = isGK ? keeperCards : fieldCards;

  const passAccuracy = (() => {
    const total = sum(selected, (g) => g.passes);
    return total > 0 ? pct(sum(selected, (g) => g.passesAccurate) / total) : "—";
  })();
  const ratingAvg = averageNullable(gkGames, (g) => g.rating, "game") ?? averageNullable(selected, (g) => g.rating, "game");

  const outcomeRows: { label: string; pick: (g: PlayerGame) => number | null }[] = [
    { label: "Golos", pick: (g) => g.shotGoals },
    { label: "Defendidos", pick: (g) => g.shotSaves },
    { label: "Para fora", pick: (g) => g.shotMisses },
    { label: "Bloqueados", pick: (g) => g.shotBlocks },
    { label: "Poste", pick: (g) => g.shotPosts },
  ];

  return (
    <div className="space-y-4">
      {stale && (
        <div className="glass border-amber-500/30 px-4 py-3 text-xs text-amber-300">
          SofaScore indisponível (scraper desligado ou a recusar leituras) — dados em cache, podem estar
          desatualizados.
        </div>
      )}

      <div className={`${CARD_GLASS} player-card`}>
        <PlayerPhoto key={info.id} id={info.id} />
        <p className="text-[11px] uppercase tracking-wide text-neutral-500">
          {info.teamName || "Equipa desconhecida"}
          {info.country ? ` · ${info.country}` : ""}
        </p>
        <h2 className="text-lg font-semibold text-neutral-100">{info.name}</h2>
        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
          {posLabel && (
            <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-neutral-300">
              {posLabel}
              {detailPos ? ` · ${detailPos}` : ""}
            </span>
          )}
          {age !== null && <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-neutral-400">{age} anos</span>}
          {info.height !== null && (
            <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-neutral-400">{info.height} cm</span>
          )}
          {footLabel && <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-neutral-400">{footLabel}</span>}
          {info.jersey && <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-neutral-400">#{info.jersey}</span>}
        </div>

        {season && (
          <div className="mt-3 border-t border-white/[0.06] pt-3">
            <p className="text-[11px] uppercase tracking-wide text-neutral-500">
              Época {season.year} · todas as competições
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-11">
              {(isGK
                ? [
                    ["Jogos", String(season.appearances)],
                    ["Minutos", String(season.minutes)],
                    ["Defesas", String(season.saves)],
                    ["Sofridos", String(season.goalsConceded)],
                    ["Sem sofrer", String(season.cleanSheets)],
                    [
                      "% defesas",
                      season.saves + season.goalsConceded > 0
                        ? pct(season.saves / (season.saves + season.goalsConceded))
                        : "—",
                    ],
                    ["Golos evitados", n2(season.goalsPrevented)],
                    ["Saídas", String(season.highClaims)],
                    ["Socos", String(season.punches)],
                    ["Amarelos", String(season.yellow)],
                    ["Vermelhos", String(season.red)],
                  ]
                : [
                    ["Jogos", String(season.appearances)],
                    ["Minutos", String(season.minutes)],
                    ["Golos", String(season.goals)],
                    ["Assists.", String(season.assists)],
                    ["Remates", String(season.shots)],
                    ["À baliza", String(season.shotsOnTarget)],
                    ["Faltas", String(season.fouls)],
                    ["Sofridas", String(season.wasFouled)],
                    ["Amarelos", String(season.yellow)],
                    ["Vermelhos", String(season.red)],
                    ["xG", n2(season.xg)],
                  ]
              ).map(([label, value]) => (
                <div key={label} className="rounded-lg bg-white/[0.03] px-2 py-1.5 text-center">
                  <p className="font-display text-base font-bold tabular-nums text-neutral-100">{value}</p>
                  <p className="text-[10px] text-neutral-500">{label}</p>
                </div>
              ))}
            </div>
            {season.tournaments.length > 0 && (
              <p className="mt-1.5 text-[10px] text-neutral-600">{season.tournaments.join(" · ")}</p>
            )}
          </div>
        )}
      </div>

      {games.length === 0 ? (
        <div className="glass px-4 py-6 text-center text-sm text-neutral-500">
          Sem jogos com ficha de jogador nos últimos {considered || 20} jogos.
          {considered > 0 && (
            <p className="mt-1 text-xs text-neutral-600">
              {didNotPlay} não jogou · {missingSheet} sem ficha de estatísticas — ficam fora da amostra, não contam
              como zero.
            </p>
          )}
        </div>
      ) : (
        <>
          <div className={CARD_GLASS}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-neutral-300">Filtros da amostra</h3>
                <p className="mt-0.5 text-[11px] text-neutral-500">
                  Amostra: <b className="font-semibold text-neutral-200">{sample}</b>{" "}
                  {sample === 1 ? "jogo" : "jogos"} com ficha · {minutes} min
                  {sample > 0 && sample < 5 && (
                    <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                      frágil (menos de 5 jogos)
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Toggle
                  value={lastN}
                  onChange={setLastN}
                  options={[5, 10, 15, 20].map((n) => ({ value: n, label: `Últimos ${n}` }))}
                />
                <Toggle
                  value={venue}
                  onChange={setVenue}
                  options={[
                    { value: "all", label: "Todos" },
                    { value: "home", label: "Casa" },
                    { value: "away", label: "Fora" },
                  ]}
                />
                <Toggle
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "game", label: "Por jogo" },
                    { value: "90", label: "Por 90 min" },
                  ]}
                />
                {hasMain && (
                  <Toggle
                    value={competition}
                    onChange={setCompetition}
                    options={[
                      { value: "all", label: "Todas as competições" },
                      {
                        value: "main",
                        label: "Só liga principal",
                        title: info.mainTournamentName ?? undefined,
                      },
                    ]}
                  />
                )}
              </div>
            </div>
            <p className="mt-2 text-[11px] text-neutral-500">
              Últimos {considered} jogos do SofaScore analisados: {didNotPlay} não jogou, {missingSheet} sem ficha
              — ficam fora da amostra (não contam como zero).
              {shotGames.length < sample && ` Pé/cabeça e xG usam ${shotGames.length}J com shotmap.`}
              {cardGames.length < sample && ` Cartões usam ${cardGames.length}J com incidentes.`}
            </p>
          </div>

          {sample === 0 ? (
            <div className="glass px-4 py-6 text-center text-sm text-neutral-500">
              Nenhum jogo na amostra com estes filtros.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {cards.map((c, i) => (
                  <StatCard
                    key={c.label}
                    label={c.label}
                    value={cardText(i, c.value)}
                    suffix={
                      c.value === null ||
                      c.label === "Jogos sem sofrer" ||
                      c.label === "% defesas" ||
                      c.label === "Defesas de penalty"
                        ? undefined
                        : modeLabel
                    }
                    hint={c.hint}
                  />
                ))}
              </div>

              <div className={CARD_GLASS}>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-neutral-300">Mercados · o que já aconteceu</h3>
                  <span className="text-[11px] text-neutral-500">
                    {sample} {sample === 1 ? "jogo" : "jogos"} na amostra · odd justa = 1 ÷ frequência
                  </span>
                </div>
                <p className="mb-2 text-xs text-neutral-500">
                  {isGK
                    ? `Mercados de guarda-redes a partir de ${gkGames.length} ${gkGames.length === 1 ? "jogo" : "jogos"} com ficha de GR. `
                    : ""}
                  Frequência real nos jogos da amostra. Não são odds de casa de apostas; linhas com menos de 5
                  jogos ficam esbatidas.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-[11px] uppercase tracking-wide text-neutral-500">
                      <tr>
                        <th className="py-1.5 pr-3 font-medium">Mercado</th>
                        <th className="py-1.5 pr-3 font-medium">Jogos</th>
                        <th className="py-1.5 pr-3 font-medium">Aconteceu</th>
                        <th className="py-1.5 font-medium">Odd justa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {markets.map((m, i) => (
                        <FragmentRow
                          key={m.label}
                          group={m.group}
                          showGroup={i === 0 || markets[i - 1].group !== m.group}
                          label={m.label}
                          sample={m.sample}
                          hits={m.hits}
                          rate={m.rate}
                          fair={m.fair}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className={`${CARD_GLASS} ${isGK ? "lg:col-span-2" : ""}`}>
                  <h3 className="mb-2 text-sm font-semibold text-neutral-300">
                    {isGK ? "Indicadores de guarda-redes" : "Outros indicadores"}
                  </h3>
                  <table className="w-full text-left text-sm">
                    <thead className="text-[11px] uppercase tracking-wide text-neutral-500">
                      <tr>
                        <th className="py-1.5 pr-3 font-medium">Indicador</th>
                        <th className="py-1.5 text-right font-medium">Média {modeLabel}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {(isGK
                        ? [
                            ["Minutos", valueOrDash(per(gkGames, (g) => g.minutes))],
                            ["Titular", pct(gkGames.filter((g) => g.started).length / Math.max(1, gkGames.length))],
                            ["Defesas", valueOrDash(perNullable(gkGames, (g) => g.saves))],
                            ["Golos sofridos", valueOrDash(perNullable(gkGames, (g) => g.goalsConceded))],
                            ["Jogos sem sofrer", cleanRate === null ? "—" : pct(cleanRate)],
                            ["% defesas", savePct === null ? "—" : pct(savePct)],
                            ["Saídas em cruzamento", valueOrDash(perNullable(gkGames, (g) => g.highClaims))],
                            ["Socos", valueOrDash(perNullable(gkGames, (g) => g.punches))],
                            ["Defesas de penalty", String(sumNullable(gkGames, (g) => g.penaltySave))],
                            ["Golos evitados", valueOrDash(perNullable(gkGames, (g) => g.goalsPrevented))],
                            ["Passes certos", passAccuracy],
                            ["Rating médio", ratingAvg === null ? "—" : n2(ratingAvg)],
                          ]
                        : [
                            ["Minutos", valueOrDash(per(selected, (g) => g.minutes))],
                            ["Titular", pct(selected.filter((g) => g.started).length / sample)],
                            ["Duelos ganhos", valueOrDash(per(selected, (g) => g.duelsWon))],
                            ["Duelos perdidos", valueOrDash(per(selected, (g) => g.duelsLost))],
                            ["Desarmes", valueOrDash(per(selected, (g) => g.tackles))],
                            ["Interceções", valueOrDash(per(selected, (g) => g.interceptions))],
                            ["Dribles ganhos", valueOrDash(per(selected, (g) => g.dribblesWon))],
                            ["Passes certos", passAccuracy],
                            ["Rating médio", ratingAvg === null ? "—" : n2(ratingAvg)],
                          ]
                      ).map(([label, value]) => (
                        <tr key={label}>
                          <td className="py-1.5 pr-3 text-neutral-300">{label}</td>
                          <td className="py-1.5 text-right font-medium tabular-nums text-neutral-100">{value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {!isGK && (
                <div className={CARD_GLASS}>
                    <h3 className="mb-1 text-sm font-semibold text-neutral-300">Resultado dos remates</h3>
                    <p className="mb-2 text-xs text-neutral-500">
                      Lido do shotmap {shotGames.length > 0 ? `(${shotGames.length} jogos com shotmap)` : "(sem shotmap)"}
                      .
                    </p>
                    <table className="w-full text-left text-sm">
                      <thead className="text-[11px] uppercase tracking-wide text-neutral-500">
                        <tr>
                          <th className="py-1.5 pr-3 font-medium">Resultado</th>
                          <th className="py-1.5 pr-3 text-right font-medium">Total</th>
                          <th className="py-1.5 text-right font-medium">Média {modeLabel}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {outcomeRows.map((r) => (
                          <tr key={r.label}>
                            <td className="py-1.5 pr-3 text-neutral-300">{r.label}</td>
                            <td className="py-1.5 pr-3 text-right tabular-nums text-neutral-400">
                              {shotGames.length > 0 ? sumNullable(shotGames, r.pick) : "—"}
                            </td>
                            <td className="py-1.5 text-right font-medium tabular-nums text-neutral-100">
                              {valueOrDash(perNullable(shotGames, r.pick))}
                            </td>
                          </tr>
                        ))}
                        <tr>
                          <td className="py-1.5 pr-3 text-neutral-300">
                            xG
                            {xgGames.length > 0 && xgGames.length < shotGames.length && (
                              <span className="ml-1.5 text-[10px] text-neutral-500">({xgGames.length}J com xG)</span>
                            )}
                          </td>
                          <td className="py-1.5 pr-3 text-right tabular-nums text-neutral-400">
                            {xgGames.length > 0 ? n2(sumNullable(xgGames, (g) => g.xg)) : "—"}
                          </td>
                          <td className="py-1.5 text-right font-medium tabular-nums text-neutral-100">
                            {valueOrDash(perNullable(shotGames, (g) => g.xg))}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  )}
              </div>

              <div className={CARD_GLASS}>
                <h3 className="mb-1 text-sm font-semibold text-neutral-300">Últimos jogos da amostra</h3>
                <p className="mb-2 text-xs text-neutral-500">
                  Cada linha é um jogo com ficha de jogador. Jogos sem ficha ou em que não jogou ficam fora da
                  amostra.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-[10px] uppercase tracking-wide text-neutral-500">
                      <tr>
                        <th className="py-1.5 pr-2 font-medium">Data</th>
                        <th className="py-1.5 pr-2 font-medium">Competição</th>
                        <th className="py-1.5 pr-2 font-medium">Adversário</th>
                        <th className="py-1.5 pr-2 text-right font-medium">Min</th>
                        {isGK ? (
                          <>
                            <th className="py-1.5 pr-2 text-right font-medium">Defesas</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Sofridos</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Sem sofrer</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Pen. def.</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Saídas</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Socos</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Rating</th>
                          </>
                        ) : (
                          <>
                            <th className="py-1.5 pr-2 text-right font-medium">Faltas</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Sofridas</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Rem.</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Baliza</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Esq.</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Dir.</th>
                            <th className="py-1.5 pr-2 text-right font-medium">Cabeça</th>
                            <th className="py-1.5 pr-2 text-right font-medium">xG</th>
                          </>
                        )}
                        <th className="py-1.5 text-right font-medium">Cartão</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {selected.map((g) => (
                        <tr key={g.eventId}>
                          <td className="whitespace-nowrap py-1.5 pr-2 tabular-nums text-neutral-400">
                            {g.date.slice(8, 10)}/{g.date.slice(5, 7)}/{g.date.slice(2, 4)}
                          </td>
                          <td className="max-w-[150px] truncate py-1.5 pr-2 text-neutral-400" title={g.tournament}>
                            {g.tournament}
                          </td>
                          <td className="max-w-[180px] truncate py-1.5 pr-2 text-neutral-200">
                            <span
                              className={`mr-1.5 inline-block rounded px-1 py-0.5 text-[9px] font-semibold ${
                                g.isHome ? "bg-emerald-500/15 text-emerald-300" : "bg-white/[0.06] text-neutral-400"
                              }`}
                              title={g.isHome ? "Em casa" : "Fora"}
                            >
                              {g.isHome ? "C" : "F"}
                            </span>{" "}
                            {g.opponent}
                            {g.scoreFor !== null && g.scoreAgainst !== null && (
                              <span className="ml-1 text-neutral-500">
                                ({g.scoreFor}–{g.scoreAgainst})
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">{g.minutes}</td>
                          {isGK ? (
                            <>
                              <td className="py-1.5 pr-2 text-right tabular-nums font-medium text-neutral-100">
                                {g.saves ?? "—"}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">
                                {g.goalsConceded ?? "—"}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums">
                                {g.goalsConceded === null ? (
                                  <span className="text-neutral-600">—</span>
                                ) : g.goalsConceded === 0 ? (
                                  <span className="font-semibold text-emerald-300">Sim</span>
                                ) : (
                                  <span className="text-neutral-500">Não</span>
                                )}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">
                                {g.penaltySave ?? "—"}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">
                                {g.highClaims ?? "—"}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">
                                {g.punches ?? "—"}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">
                                {g.rating === null ? "—" : n2(g.rating)}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="py-1.5 pr-2 text-right tabular-nums font-medium text-neutral-100">
                                {g.fouls}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">
                                {g.wasFouled}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums font-medium text-neutral-100">
                                {g.shots}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums font-medium text-neutral-100">
                                {g.shotsOnTarget}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">
                                {g.leftFoot ?? "—"}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">
                                {g.rightFoot ?? "—"}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">
                                {g.head ?? "—"}
                              </td>
                              <td className="py-1.5 pr-2 text-right tabular-nums text-neutral-300">
                                {g.xg === null ? "—" : n2(g.xg)}
                              </td>
                            </>
                          )}
                          <td className="py-1.5 text-right">
                            {g.red !== null && g.red > 0 ? (
                              <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-red-300">
                                {g.red > 1 ? `${g.red}V` : "Vermelho"}
                              </span>
                            ) : g.yellow !== null && g.yellow > 0 ? (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                {g.yellow > 1 ? `${g.yellow}A` : "Amarelo"}
                              </span>
                            ) : (
                              <span className="text-neutral-600">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t border-white/[0.09] text-[11px]">
                      <tr className="text-neutral-300">
                        <td className="py-1.5 pr-2 font-semibold" colSpan={3}>
                          Total ({sample} {sample === 1 ? "jogo" : "jogos"})
                        </td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{minutes}</td>
                        {isGK ? (
                          <>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {gkGames.length > 0 ? sumNullable(gkGames, (g) => g.saves) : "—"}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {gkGames.length > 0 ? sumNullable(gkGames, (g) => g.goalsConceded) : "—"}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {gkGames.length > 0 ? `${cleanSheets}/${gkGames.length}` : "—"}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {gkGames.length > 0 ? sumNullable(gkGames, (g) => g.penaltySave) : "—"}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {gkGames.length > 0 ? sumNullable(gkGames, (g) => g.highClaims) : "—"}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {gkGames.length > 0 ? sumNullable(gkGames, (g) => g.punches) : "—"}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {ratingAvg === null ? "—" : n2(ratingAvg)}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {sum(selected, (g) => g.fouls)}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {sum(selected, (g) => g.wasFouled)}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">{sum(selected, (g) => g.shots)}</td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {sum(selected, (g) => g.shotsOnTarget)}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {shotGames.length > 0 ? sumNullable(shotGames, (g) => g.leftFoot) : "—"}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {shotGames.length > 0 ? sumNullable(shotGames, (g) => g.rightFoot) : "—"}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {shotGames.length > 0 ? sumNullable(shotGames, (g) => g.head) : "—"}
                            </td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {xgGames.length > 0 ? n2(sumNullable(xgGames, (g) => g.xg)) : "—"}
                            </td>
                          </>
                        )}
                        <td className="py-1.5 text-right tabular-nums">
                          {cardGames.length > 0
                            ? `${sumNullable(cardGames, (g) => g.yellow)}A ${sumNullable(cardGames, (g) => g.red)}V`
                            : "—"}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function FragmentRow({
  group,
  showGroup,
  label,
  sample,
  hits,
  rate,
  fair,
}: {
  group: string;
  showGroup: boolean;
  label: string;
  sample: number;
  hits: number;
  rate: number;
  fair: number | null;
}) {
  return (
    <>
      {showGroup && (
        <tr>
          <td colSpan={4} className="pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
            {group}
          </td>
        </tr>
      )}
      <tr className={sample > 0 && sample < 5 ? "text-neutral-500" : ""}>
        <td className="py-1.5 pr-3 text-neutral-200">{label}</td>
        <td className="py-1.5 pr-3 tabular-nums text-neutral-400">
          {sample > 0 ? `${sample}` : "—"}
          {sample > 0 && sample < 5 && <span className="ml-1 text-[10px] text-amber-400/70">frágil</span>}
        </td>
        <td className="py-1.5 pr-3 font-medium tabular-nums text-neutral-100">
          {sample > 0 ? pct(rate) : "—"}
          {sample > 0 && (
            <span className="ml-1.5 text-[10px] font-normal text-neutral-500">
              ({hits}/{sample})
            </span>
          )}
        </td>
        <td className="py-1.5 tabular-nums text-neutral-400">{fair === null ? "—" : odd(rate)}</td>
      </tr>
    </>
  );
}

// SofaScore's portrait; a player without one simply has no picture.
function PlayerPhoto({ id }: { id: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://api.sofascore.app/api/v1/player/${id}/image`}
      alt=""
      width={112}
      height={112}
      referrerPolicy="no-referrer"
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailed(true);
      }}
      onError={() => setFailed(true)}
      className="player-photo"
    />
  );
}
