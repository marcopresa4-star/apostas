import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/requireAdmin";
import { LEAGUES, isInternational, loadLeague, type LeagueData } from "@/lib/footballData";
import { createClient } from "@/lib/supabase/server";
import { linkLocalName, loadMaps, sofaTeamIdFor, teamLastGame, tournamentSeasons, seasonTeamNames } from "@/lib/sofaHistory";
import { matchTeamIn } from "@/lib/liveMatch";
import TeamSearch from "@/components/TeamSearch";

// Bounded parallelism for the team-index sweep below.
async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  });
  await Promise.all(workers);
  return out;
}
import {
  loadSofaLeague,
  teamCornersCards,
  teamGoalTiming,
  fixtureEventId,
  type GoalTiming,
  type OfficialStanding,
  type TeamCountsSummary,
} from "@/lib/sofaLeague";
import { eventOdds } from "@/lib/sofaOdds";
import { findRealOdd, oddsKeyFor } from "@/lib/oddsParse";
import { AH_ALL_LINES } from "@/lib/recommendation";
import { HOUR_MS } from "@/lib/sofaCache";
import { loadSofaInternational } from "@/lib/sofaIntl";
import { activeTeams, isoDaysAgo, toPlayed } from "@/lib/internationalData";
import { WINDOW_YEARS } from "@/lib/internationalModel";
import { fitInternational, predictInternational } from "@/lib/internationalModel";
import { lastLeagueGameDate, nextLeagueGameDate, headToHead } from "@/lib/footballModel";
import { daysBetween, encodeExtra, parseExtras, restFor, type LastGame } from "@/lib/extraGames";
import MatchupForm, { type AdjustValues } from "@/components/MatchupForm";
import MatchupReport from "@/components/MatchupReport";
import MatchPlayersLoader from "@/components/MatchPlayersLoader";
import MatchPitchLoader from "@/components/MatchPitchLoader";
import EstatisticasTabs from "@/components/EstatisticasTabs";
import { first, todayISO as todayOf } from "@/lib/searchParams";
import { ADJUST_KEYS, adjustFromParams } from "@/lib/adjustments";
import { loadAutoTune } from "@/lib/autoTune";
import { WEIGHT_KEYS, isNeutralW, predictWeighted, weightsFromParams, type ModelWeights, type TeamStyle, type WeightsCtx } from "@/lib/modelWeights";
import Icon from "@/components/Icon";

const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const daysText = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;


export default async function EstatisticasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const params = await searchParams;
  let liga = first(params.liga);
  let casa = first(params.casa);
  let fora = first(params.fora);
  const raw: Record<string, string> = Object.fromEntries(ADJUST_KEYS.map((key) => [key, first(params[key])]));
  // Model weights (sliders): neutral by default, so plain links predict exactly as before.
  const wraw: Record<string, string> = Object.fromEntries(WEIGHT_KEYS.map((key) => [key, first(params[key])]));
  wraw.forma_local = first(params.forma_local);
  const { weights, styles } = weightsFromParams(wraw);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Paste-a-link analysis: a SofaScore link (even pre-match) resolves to
  // league + local teams, which then flow through the normal analysis below.
  const analisarLink = first(params.analisar).trim();
  const linkNotes: string[] = [];
  if (analisarLink && user) {
    const { resolveSofaLink } = await import("@/lib/sofaLeague");
    const resolved = await resolveSofaLink(supabase, user.id, analisarLink).catch(() => ({ error: "Falhou a leitura do link." }));
    if ("error" in resolved) {
      linkNotes.push(resolved.error);
    } else {
      if (resolved.leagueCode) liga = resolved.leagueCode;
      if (resolved.casa) casa = resolved.casa;
      if (resolved.fora) fora = resolved.fora;
      linkNotes.push(`Jogo: ${resolved.homeSofa} vs ${resolved.awaySofa}${resolved.tournament ? ` · ${resolved.tournament}` : ""}.`);
      linkNotes.push(...resolved.warnings);
    }
  }

  const league = LEAGUES.find((l) => l.code === liga) ?? null;
  const international = league !== null && isInternational(league.code);
  const neutral = international && first(params.neutro) === "1";
  const askedDate = DATE.test(first(params.data_jogo)) ? first(params.data_jogo) : "";
  const weightsKey = international ? "" : JSON.stringify([weights, styles]);

  const maps = !international && user ? await loadMaps(supabase, user.id, "tournament") : [];
  // SofaScore only: unmapped leagues/selects fall back to a teach-me note.
  const mapped = league !== null && maps.some((m) => m.name_key === league.code);
  const intlMaps = international && user ? (await loadMaps(supabase, user.id, "team")).some((m) => m.name_key.startsWith("int:")) : false;
  const useSofa = mapped && user !== null;
  const useSofaIntl = international && intlMaps && user !== null;

  // A game was asked for: the report goes first, the pickers fold.
  const showing = league !== null && casa !== "" && fora !== "" && casa !== fora;

  return (
    <div data-wide>
      <h1 className="hero-title mb-3"><Icon name="calc" className="mr-2 inline-block h-8 w-8 -translate-y-0.5 text-emerald-300" /> <span className="title-glow">Estatísticas</span><span className="hero-underline" /></h1>
      {!showing && (
      <p className="mb-4 text-sm text-neutral-500">
        Escolhe duas equipas da mesma liga e vê como têm jogado e a probabilidade de cada resultado se se
        enfrentassem.
      </p>
      )}

      <EstatisticasTabs />

      <Foldable when={showing} label="Colar outro link do SofaScore">
      <form
        method="get"
        action="/estatisticas"
        className="mb-4 flex max-w-4xl flex-col gap-2 glass p-4 shadow-sm sm:flex-row"
      >
        <input
          type="text"
          name="analisar"
          defaultValue={first(params.analisar)}
          placeholder="Ou cola o link do jogo no SofaScore (mesmo por começar)…"
          className="w-full rounded-lg border border-white/[0.09] bg-white/[0.03] px-3 py-2 text-neutral-100 outline-none transition-colors placeholder:text-neutral-600 focus:border-emerald-500"
        />
        <button
          type="submit"
          className="btn-glow shrink-0 px-4 py-2"
        >
          Analisar
        </button>
      </form>
      </Foldable>

      {linkNotes.length > 0 && (
        <div className="mb-3 rounded-xl border border-sky-800/50 bg-sky-950/20 px-4 py-2.5 text-xs leading-relaxed text-neutral-300">
          {linkNotes.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </div>
      )}

      {league && !useSofa && !useSofaIntl && (
        <p className="mb-3 rounded-xl border border-dashed border-white/[0.07] px-4 py-3 text-xs leading-relaxed text-neutral-400">
          {international ? (
            <>
              As seleções ainda não estão ligadas ao SofaScore.{" "}
              <Link href="/estatisticas/mapa?selecoes=1" className="font-medium text-emerald-400 hover:underline">
                Ligar seleções no Mapa
              </Link>{" "}
              (um clique liga todas; depois esta liga fica disponível).
            </>
          ) : (
            <>
              Sem dados desta liga no SofaScore.{" "}
              <Link href="/estatisticas/mapa" className="font-medium text-emerald-400 hover:underline">
                Mapear no Mapa SofaScore
              </Link>
              .
            </>
          )}
        </p>
      )}

      <Suspense
        key={`${liga}|${casa}|${fora}|${useSofa}|${useSofaIntl}|${askedDate}|${neutral}|${weightsKey}|${first(params.analisar)}`}
        fallback={
          <p className="mt-4 rounded-xl border border-dashed border-white/[0.07] px-4 py-10 text-center text-sm text-neutral-500">
            A carregar os jogos… (a primeira vez em modo SofaScore demora vários minutos; depois é cache)
          </p>
        }
      >
        <CompararBody
          liga={liga}
          casa={casa}
          fora={fora}
          raw={raw}
          neutral={neutral}
          askedDate={askedDate}
          weights={weights}
          styles={styles}
          wraw={wraw}
          useSofa={useSofa}
          useSofaIntl={useSofaIntl}
          userId={user?.id ?? null}
        />
      </Suspense>
    </div>
  );
}

// Folds its children under a one-line summary when asked to.
function Foldable({ when, label, children }: { when: boolean; label: string; children: React.ReactNode }) {
  if (!when) return <>{children}</>;
  return (
    <details className="mb-3">
      <summary className="cursor-pointer text-sm font-medium text-neutral-400">{label}</summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

// The last analysed games (from the calibration log): one click re-opens
// them, without picking league and teams again. Only on the idle screen.
async function RecentAnalyses({ userId }: { userId: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("calibration_picks")
    .select("league, home, away")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(60);
  const seen = new Set<string>();
  const games: { league: string; home: string; away: string }[] = [];
  for (const r of (data ?? []) as { league: string; home: string; away: string }[]) {
    const id = `${r.league}|${r.home}|${r.away}`;
    if (seen.has(id)) continue;
    seen.add(id);
    games.push(r);
    if (games.length >= 8) break;
  }
  if (games.length === 0) return null;
  return (
    <div className="mb-4 max-w-4xl glass p-4">
      <h2 className="mb-2 text-sm font-semibold text-neutral-300">Últimas análises</h2>
      <div className="flex flex-wrap gap-2">
        {games.map((g) => {
          const label = LEAGUES.find((l) => l.code === g.league)?.label ?? g.league;
          const href = `/estatisticas?${new URLSearchParams({ liga: g.league, casa: g.home, fora: g.away })}`;
          return (
            <Link
              key={`${g.league}|${g.home}|${g.away}`}
              href={href}
              className="card-row rounded-xl px-3 py-2 transition hover:border-white/[0.15]"
            >
              <p className="text-sm font-medium text-neutral-100">
                {g.home} <span className="text-neutral-500">vs</span> {g.away}
              </p>
              <p className="text-[11px] text-neutral-500">{label}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// Team index for the idle search box: current teams of every mapped club
// league (standings reads, cached). Slow on cold cache, streamed in alone.
async function TeamSearchLoader({ userId }: { userId: string }) {
  const supabase = await createClient();
  const maps = await loadMaps(supabase, userId, "tournament").catch(() => []);
  const codes = new Set(maps.map((m) => m.name_key));
  const leagues = LEAGUES.filter((l) => codes.has(l.code) && !l.code.startsWith("int."));
  const byLeague = await pool(leagues, 8, async (l) => {
    const seasons = await tournamentSeasons(supabase, userId, maps.find((m) => m.name_key === l.code)!.sofascore_id).catch(() => []);
    if (seasons.length === 0) return [];
    const teams = await seasonTeamNames(supabase, userId, maps.find((m) => m.name_key === l.code)!.sofascore_id, seasons[0].id, true).catch(
      () => [] as string[]
    );
    return teams.map((team) => ({ team, league: l.code, leagueLabel: l.label as string }));
  });
  const index = byLeague.flat();
  if (index.length === 0) return null;
  return <TeamSearch index={index} />;
}

// Everything below the tabs streams in: slow SofaScore loads no longer hold
// the whole page. Props are plain params (serializable for the boundary).
async function CompararBody({
  liga,
  casa,
  fora,
  raw,
  neutral,
  askedDate,
  weights,
  styles,
  wraw,
  useSofa,
  useSofaIntl,
  userId,
}: {
  liga: string;
  casa: string;
  fora: string;
  raw: Record<string, string>;
  neutral: boolean;
  askedDate: string;
  weights: ModelWeights;
  styles: { home: TeamStyle; away: TeamStyle };
  wraw: Record<string, string>;
  useSofa: boolean;
  useSofaIntl: boolean;
  userId: string | null;
}) {
  const typedAdjust = { home: adjustFromParams(raw, "casa"), away: adjustFromParams(raw, "fora") };

  // Games of other competitions typed in by hand, and the date of the game.
  const extras = { casa: parseExtras(raw.extra_casa), fora: parseExtras(raw.extra_fora) };
  const league = LEAGUES.find((l) => l.code === liga) ?? null;
  const international = league !== null && isInternational(league.code);

  const now = new Date();
  const supabase = await createClient();
  let sofaMeta: { games: number; latest: string | null; unlinked: string[]; stale: boolean } | null = null;
  let data: LeagueData | null = null;
  let sofaTables: { name: string; rows: OfficialStanding[] }[] = [];
  // Self-tuning from the calibration log (null until 50 decided picks per
  // family): the report prices with it when present.
  const tune = userId ? await loadAutoTune(supabase, userId).catch(() => null) : null;
  if (league && userId) {
    if (useSofa) {
      const sofa = await loadSofaLeague(supabase, userId, league.code, { history: true }).catch(() => null);
      if (sofa) {
        sofaMeta = { games: sofa.data.matches.length, latest: sofa.data.latest, unlinked: sofa.unlinked, stale: sofa.stale };
        data = sofa.data;
        sofaTables = sofa.tables;
      }
    } else if (useSofaIntl) {
      const sofa = await loadSofaInternational(supabase, userId, now).catch(() => null);
      if (sofa) {
        const windowFrom = isoDaysAgo(now, WINDOW_YEARS * 365);
        const recent = sofa.games.filter((g) => g.date >= windowFrom);
        const from = isoDaysAgo(now, 365);
        const nlGames = sofa.games.filter((g) => /nations league/i.test(g.tournament));
        // Nations League sides play few games (League D groups have 4): like
        // the file source, every side with a recent NL game lists, no minimum.
        const nlSince = isoDaysAgo(now, 913);
        const nlTeams = [...new Set(nlGames.filter((g) => g.date >= nlSince).flatMap((g) => [g.home, g.away]))].sort(
          (a, b) => a.localeCompare(b)
        );
        const teams = league.code === "int.nl" ? nlTeams : activeTeams(sofa.games, now);
        sofaMeta = {
          games: recent.length,
          latest: recent.at(-1)?.date ?? null,
          unlinked: sofa.unlinked,
          stale: sofa.stale,
        };
        data = {
          matches: recent.map(toPlayed),
          teams,
          fixtures: sofa.games
            .filter((g) => g.date >= from)
            .map((g) => ({ date: g.date, team1: g.home, team2: g.away, ft: [g.hg, g.ag] as [number, number], competition: g.tournament })),
          latest: sofa.games.at(-1)?.date ?? null,
          seasons: [],
          history: sofa.games.filter((g) => g.date < windowFrom).map(toPlayed),
          historyFrom: null,
          intl: recent,
          source: "sofascore",
          season: { id: "12m", from, to: now.toISOString().slice(0, 10), label: "últimos 12 meses" },
          calendar: "none",
        };
      }
    }
  }

  const teams = data?.teams ?? [];
  // Incoming links (Previsões, Ao vivo, bots, Jogos por dia...) carry mixed
  // spellings of the same club — SofaScore itself writes "Como" in the
  // standings and "Como 1907" in the fixtures: exact, then Map translation,
  // then the same tolerant name fit the boards use.
  if (data && userId && (!teams.includes(casa) || !teams.includes(fora))) {
    const teamMaps = await loadMaps(supabase, userId, "team").catch(() => []);
    if (!teams.includes(casa)) casa = linkLocalName(teamMaps, casa) ?? matchTeamIn(casa, teams) ?? casa;
    if (!teams.includes(fora)) fora = linkLocalName(teamMaps, fora) ?? matchTeamIn(fora, teams) ?? fora;
  }
  const ready = data !== null && casa !== "" && fora !== "" && teams.includes(casa) && teams.includes(fora);
  const sameTeam = casa !== "" && casa === fora;

  const todayISO = todayOf(now);

  // National teams have their own model: every team's attack and defence are
  // fitted together, and a neutral venue takes the home advantage away.
  const fit = ready && international && data ? fitInternational(data.intl ?? [], now) : null;
  let predictFn = fit ? (ratio: number) => predictInternational(fit, casa, fora, { neutral, ratio }) : undefined;

  // Model weights (clubs only): table positions from the official table when
  // the source has one, head-to-head averages from every season in the data.
  // Neutral weights reproduce predict() exactly, so plain links are untouched.
  if (ready && data && !international) {
    const official = sofaTables.length > 0 ? sofaTables[0] : null;
    const posOf = (team: string): number | null => {
      if (!official) return null;
      const at = official.rows.findIndex((r) => r.team === team);
      return at >= 0 ? at + 1 : null;
    };
    const meetings = headToHead([...data.history, ...data.matches], casa, fora);
    const avgFor = (team: string): number | null => {
      if (meetings.length === 0) return null;
      const total = meetings.reduce((s, m) => s + (m.team1 === team ? m.ft[0] : m.ft[1]), 0);
      return total / meetings.length;
    };
    const wctx: WeightsCtx = {
      homePos: posOf(casa),
      awayPos: posOf(fora),
      teamCount: official ? official.rows.length : 0,
      h2hHome: avgFor(casa),
      h2hAway: avgFor(fora),
      h2hGames: meetings.length,
    };
    predictFn = (ratio: number) => predictWeighted(data.matches, casa, fora, now, ratio, weights, styles, wctx);
  }

  // When these two meet in the league, from the calendar (home side as chosen).
  const scheduled =
    data?.fixtures
      .filter((f) => f.team1 === casa && f.team2 === fora && f.date >= todayISO)
      .map((f) => f.date)
      .sort()[0] ?? "";
  const matchDate = askedDate || scheduled;

  // Days of rest before that game, from the league calendar and the games typed
  // in. What was typed in the "Dias de descanso" field wins over it.
  const restOf = (team: string, typed: typeof extras.casa): LastGame | null =>
    data && matchDate && team ? restFor(matchDate, data.fixtures, team, typed) : null;
  const autoRest = { home: restOf(casa, extras.casa), away: restOf(fora, extras.fora) };
  // Clubs in cups/Europe: the real last game may not be a league game. The
  // team's SofaScore event list covers every competition; the most recent of
  // the two wins (the typed-in games are already inside the league figure).
  // National sides already list every competition, so this is clubs only.
  if (useSofa && data && matchDate && userId) {
    const lastAllComp = async (team: string): Promise<LastGame | null> => {
      if (!team) return null;
      const id = await sofaTeamIdFor(supabase, userId, team).catch(() => null);
      if (!id) return null;
      const last = await teamLastGame(supabase, userId, id, matchDate).catch(() => null);
      if (!last) return null;
      return { date: last.date, competition: last.tournament.split(",")[0], days: daysBetween(last.date, matchDate) };
    };
    const [lastCasa, lastFora] = await Promise.all([lastAllComp(casa), lastAllComp(fora)]);
    if (lastCasa && (!autoRest.home || lastCasa.date > autoRest.home.date)) autoRest.home = lastCasa;
    if (lastFora && (!autoRest.away || lastFora.date > autoRest.away.date)) autoRest.away = lastFora;
  }
  // Real odds for this exact fixture, when the bookmakers price it (usually
  // from a few days out): the calendar carries the SofaScore event id. Clubs
  // read it off their fixture; national sides look the pairing up in the
  // upcoming lists (same orientation only — flipped sides would invert 1X2).
  let realByKey: Record<string, number> = {};
  let realOpenByKey: Record<string, number> = {};
  // Event id of the selected fixture, also used by the streamed player markets
  // block (probable/confirmed lineup + each starter's recent sheets).
  let matchEventId: number | null = null;
  const fillRealOdds = async (uid: string, eventId: number): Promise<void> => {
    const parsed = await eventOdds(supabase, uid, eventId, HOUR_MS).catch(() => null);
    if (!parsed) return;
    const byKey: Record<string, number> = {};
    const openByKey: Record<string, number> = {};
    for (const m of parsed.markets) {
      for (const c of m.choices) {
        byKey[c.key] = c.odd;
        if (c.open !== null && c.open !== undefined) openByKey[c.key] = c.open;
      }
    }
    const keys = [
      "home", "draw", "away", "1x", "x2", "12",
      "dnb:home", "dnb:away",
      "btts:yes", "btts:no",
      "over:0.5", "under:0.5", "over:1", "under:1", "over:1.5", "under:1.5",
      "over:2", "under:2", "over:2.5", "under:2.5",
      "over:3", "under:3", "over:3.5", "under:3.5",
      "over:4", "under:4", "over:4.5", "under:4.5",
      // Asian quarter totals: the key mapping to the bookmaker's line is
      // generic (`ou:1.75:over`), so these attach whenever the house prices them.
      ...[1.25, 1.75, 2.25, 2.75, 3.25, 3.75, 4.25].flatMap((line) => [
        `over:${line}`,
        `under:${line}`,
      ]),
      "ht:home", "ht:draw", "ht:away",
      ...AH_ALL_LINES.flatMap((line) => [`ah:home:${line}`, `ah:away:${line}`]),
      ...[0.5, 1, 1.5, 2, 2.5].flatMap((line) => [
        `to:home:${line}`,
        `tu:home:${line}`,
        `to:away:${line}`,
        `tu:away:${line}`,
      ]),
    ];
    for (const k of keys) {
      const odd = findRealOdd(byKey, k, casa, fora);
      if (odd !== undefined) realByKey[k] = odd;
      const openKey = oddsKeyFor(k, casa, fora);
      if (openKey && openByKey[openKey] !== undefined) realOpenByKey[k] = openByKey[openKey];
    }
  };
  if (useSofa && data && userId && matchDate && casa && fora) {
    const fx = data.fixtures.find((f) => f.team1 === casa && f.team2 === fora && f.date === matchDate);
    const eventId = fx ? fixtureEventId(fx) : null;
    if (eventId) {
      matchEventId = eventId;
      await fillRealOdds(userId, eventId);
    }
  } else if (useSofaIntl && data && userId && casa && fora) {
    const { loadUpcomingIntl } = await import("@/lib/sofaIntl");
    // Only the two sides' own lists can hold this pairing: sweeping every
    // linked team here queued dozens of reads behind the history sweep above.
    const teamMaps = await loadMaps(supabase, userId, "team").catch(() => []);
    const sofaIdOf = (local: string): number | null => {
      const hit = teamMaps.find((m) => m.local_name === local) ?? teamMaps.find((m) => m.name === local);
      return hit && Number.isInteger(hit.sofascore_id) && hit.sofascore_id > 0 ? hit.sofascore_id : null;
    };
    const homeId = sofaIdOf(casa);
    const awayId = sofaIdOf(fora);
    const upcoming = await loadUpcomingIntl(
      supabase,
      userId,
      todayISO,
      false,
      homeId !== null && awayId !== null ? [homeId, awayId] : undefined
    ).catch(() => []);
    const same = upcoming.filter((g) => g.home === casa && g.away === fora);
    const fx = (matchDate ? same.find((g) => g.date === matchDate) : undefined) ?? same[0] ?? null;
    if (fx) {
      matchEventId = fx.id;
      await fillRealOdds(userId, fx.id);
    }
  }
  // Profile of each side over its last league games: goal timing per 15' (when
  // it scores and concedes) and corners/cards (full time and first half).
  // Cached per game; corners/cards never feed the model, only the report.
  let timing: { home: GoalTiming | null; away: GoalTiming | null } | null = null;
  let counts: { home: TeamCountsSummary | null; away: TeamCountsSummary | null } | null = null;
  if (useSofa && data && userId && casa && fora) {
    const [timingCasa, timingFora, countsCasa, countsFora] = await Promise.all([
      teamGoalTiming(supabase, userId, liga, casa).catch(() => null),
      teamGoalTiming(supabase, userId, liga, fora).catch(() => null),
      teamCornersCards(supabase, userId, liga, casa).catch(() => null),
      teamCornersCards(supabase, userId, liga, fora).catch(() => null),
    ]);
    if (timingCasa || timingFora) timing = { home: timingCasa, away: timingFora };
    if (countsCasa || countsFora) counts = { home: countsCasa, away: countsFora };
  }
  const adjust = {
    home: { ...typedAdjust.home, restDays: typedAdjust.home.restDays ?? autoRest.home?.days ?? null },
    away: { ...typedAdjust.away, restDays: typedAdjust.away.restDays ?? autoRest.away?.days ?? null },
  };
  const restNote = (team: string, typed: number | null, auto: LastGame | null) =>
    auto && typed === null
      ? `Descanso de ${team}: ${daysText(auto.days)} (último jogo: ${auto.competition || "liga"}, ${dayMonth(auto.date)}), calculado para o jogo de ${dayMonth(matchDate)}.`
      : "";
  const notes = [
    restNote(casa, typedAdjust.home.restDays, autoRest.home),
    restNote(fora, typedAdjust.away.restDays, autoRest.away),
  ].filter(Boolean);

  // Swapping home and away swaps the adjustments and the games typed in too.
  const swap = new URLSearchParams({ liga, casa: fora, fora: casa });
  for (const key of ADJUST_KEYS) {
    const other = key.endsWith("_casa") ? key.replace("_casa", "_fora") : key.replace("_fora", "_casa");
    swap.set(other, raw[key]);
  }
  if (askedDate) swap.set("data_jogo", askedDate);
  if (neutral) swap.set("neutro", "1");
  for (const key of WEIGHT_KEYS) {
    if (key === "estilo_casa") {
      if (wraw.estilo_fora) swap.set("estilo_casa", wraw.estilo_fora);
    } else if (key === "estilo_fora") {
      if (wraw.estilo_casa) swap.set("estilo_fora", wraw.estilo_casa);
    } else if (wraw[key]) {
      swap.set(key, wraw[key]);
    }
  }
  for (const game of extras.casa) swap.append("extra_fora", encodeExtra(game));
  for (const game of extras.fora) swap.append("extra_casa", encodeExtra(game));
  const swapHref = `/estatisticas?${swap}`;

  // "Repor predefinições" keeps everything but the weights and styles.
  const reset = new URLSearchParams({ liga, casa, fora });
  for (const key of ADJUST_KEYS) {
    if (raw[key]) reset.set(key, raw[key]);
  }
  if (askedDate) reset.set("data_jogo", askedDate);
  if (neutral) reset.set("neutro", "1");
  for (const game of extras.casa) reset.append("extra_casa", encodeExtra(game));
  for (const game of extras.fora) reset.append("extra_fora", encodeExtra(game));
  const resetWeightsHref = `/estatisticas?${reset}`;

  // Under the rest field: what was worked out for the game's date, or else
  // what the calendar says. All competitions count (plus the typed-in games).
  const restHint = (team: string, auto: LastGame | null) => {
    if (!data || !team) return "";
    if (auto) {
      return `Calculado para ${dayMonth(matchDate)}: ${daysText(auto.days)} (último jogo: ${auto.competition || "liga"}, ${dayMonth(auto.date)}). Conta todas as competições e os jogos que acrescentares.`;
    }
    const last = lastLeagueGameDate(data.fixtures, team, todayISO);
    const next = nextLeagueGameDate(data.fixtures, team, todayISO);
    const parts: string[] = [];
    if (last) {
      const days = Math.round((now.getTime() - new Date(`${last}T12:00:00`).getTime()) / DAY_MS);
      parts.push(`Último jogo da liga: ${dayMonth(last)} (há ${daysText(days)}).`);
    }
    if (next) parts.push(`Próximo: ${dayMonth(next)}.`);
    parts.push("Se faltar algum jogo (amigáveis), acrescenta-o abaixo ou confirma.");
    return parts.join(" ");
  };

  return (
    <>
      {useSofaIntl && sofaMeta && (
        <div className="mb-3 rounded-xl border border-sky-800/50 bg-sky-950/20 px-4 py-2.5 text-xs leading-relaxed text-neutral-300">
          <p>
            <span className="font-medium text-sky-300">Dados SofaScore (seleções):</span> {sofaMeta.games} jogos nos
            últimos 8 anos{sofaMeta.latest ? `, até ${sofaMeta.latest.slice(8, 10)}/${sofaMeta.latest.slice(5, 7)}` : ""}.
            Campo neutro estimado pelo torneio (sem recinto nos dados). Clubes, olímpicas e regiões ficam de fora sozinhos.
            {sofaMeta.stale && " SofaScore indisponível (scraper desligado ou a recusar leituras) — dados em cache, podem estar desatualizados."}
          </p>
          {sofaMeta.unlinked.length > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer text-emerald-300/90 hover:underline">
                Grafias por ligar no Mapa ({sofaMeta.unlinked.length})
              </summary>
              <p className="mt-1 text-neutral-400">{sofaMeta.unlinked.join(", ")}.</p>
            </details>
          )}
        </div>
      )}
      {useSofa && sofaMeta && (
        <p className="mb-3 rounded-xl border border-sky-800/50 bg-sky-950/20 px-4 py-2.5 text-xs leading-relaxed text-neutral-300">
          <span className="font-medium text-sky-300">Dados SofaScore:</span> {sofaMeta.games} jogos nas últimas 3
          épocas{sofaMeta.latest ? `, até ${sofaMeta.latest.slice(8, 10)}/${sofaMeta.latest.slice(5, 7)}` : ""}
          {sofaMeta.unlinked.length > 0 ? `. Grafias por ligar no Mapa: ${sofaMeta.unlinked.join(", ")}.` : "."}
          {sofaMeta.stale && " SofaScore indisponível (scraper desligado ou a recusar leituras) — dados em cache, podem estar desatualizados."}
        </p>
      )}

      <Foldable when={ready} label="Mudar jogo ou ajustes">
      <MatchupForm
        leagues={LEAGUES}
        liga={league?.code ?? ""}
        teams={teams}
        casa={casa}
        fora={fora}
        adjust={raw as unknown as AdjustValues}
        restHint={{ casa: restHint(casa, autoRest.home), fora: restHint(fora, autoRest.away) }}
        restAuto={{ casa: autoRest.home?.days ?? null, fora: autoRest.away?.days ?? null }}
        extras={extras}
        matchDate={askedDate}
        scheduledDate={scheduled}
        pesos={wraw}
        pesosAtivos={!isNeutralW(weights, styles)}
        resetPesosHref={resetWeightsHref}
        international={international}
        neutral={neutral}
      />
      </Foldable>

      {league && data === null && (useSofa || useSofaIntl) && (
        <p className="mt-4 rounded-lg bg-red-950 px-4 py-3 text-sm text-red-300">
          Não foi possível carregar os dados desta liga. Tenta outra vez daqui a pouco.
        </p>
      )}

      {sameTeam && (
        <p className="mt-4 rounded-lg bg-red-950 px-4 py-3 text-sm text-red-300">
          Escolhe duas equipas diferentes.
        </p>
      )}

      {league && data && !ready && !sameTeam && (
        <p className="mt-4 text-sm text-neutral-500">Escolhe a equipa da casa e a de fora e clica em Calcular.</p>
      )}

      {ready && league && data && (
        <MatchupReport
          matches={data.matches}
          history={data.history}
          historyFrom={data.historyFrom}
          currentSeason={data.season}
          international={international}
          predictFn={predictFn}
          home={casa}
          away={fora}
          leagueLabel={league.label}
          leagueCode={liga}
          gameDate={matchDate || todayISO}
          latest={data.latest}
          swapHref={swapHref}
          now={now}
          fixtures={data.fixtures}
          adjust={adjust}
          extras={{ home: extras.casa, away: extras.fora }}
          notes={notes}
          venueWeight={weights.venue / 100}
          timing={timing}
          counts={counts}
          realByKey={realByKey}
          realOpenByKey={realOpenByKey}
          tables={sofaTables.length > 0 ? sofaTables : undefined}
          tune={tune}
          playersSection={
            matchEventId && userId ? (
              <Suspense
                key={matchEventId}
                fallback={
                  <div className="glass p-4 text-xs text-neutral-500">
                    A carregar os onzes e os mercados de jogador… (a primeira vez lê os últimos jogos de cada
                    titular; depois fica em cache)
                  </div>
                }
              >
                <>
                  {/* 5 · the two elevens on a pitch */}
                  <MatchPitchLoader eventId={matchEventId} homeName={casa} awayName={fora} />
                  <MatchPlayersLoader
                    userId={userId}
                    eventId={matchEventId}
                    homeName={casa}
                    awayName={fora}
                  />
                </>
              </Suspense>
            ) : undefined
          }
        />
      )}

      {!league && userId && (
        <RecentAnalyses userId={userId} />
      )}

      {!league && userId && (
        <Suspense>
          <TeamSearchLoader userId={userId} />
        </Suspense>
      )}

      {!league && (
        <p className="mt-4 text-xs leading-relaxed text-neutral-500">
          Ligas disponíveis: Portugal (2 divisões), Inglaterra (4 divisões), Espanha, Itália, Alemanha, França (2 divisões cada),
          Países Baixos (2 divisões), Bélgica, Áustria, Escócia, Turquia, Grécia, Croácia, Roménia, Polónia, Dinamarca, Suíça, México, Japão,
          Brasil, Argentina, EUA, Noruega, Suécia, Finlândia, Irlanda, China e Paraguai (Clausura). Também há as seleções nacionais (todas, ou
          só as da Liga das Nações), com um modelo próprio e campo neutro. Só faltam as que não têm fonte gratuita com
          os resultados (a Rússia está parada desde agosto). Os dados dos clubes vêm do projeto{" "}
          <Link
            href="https://github.com/openfootball/football.json"
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-400 hover:underline"
          >
            openfootball
          </Link>{" "}
          e, nas ligas que ele não tem ou não atualiza, de{" "}
          <Link
            href="https://www.football-data.co.uk"
            target="_blank"
            rel="noopener noreferrer"
          >
            football-data.co.uk
          </Link>
          , e os das seleções do projeto{" "}
          <Link
            href="https://github.com/martj42/international_results"
            target="_blank"
            rel="noopener noreferrer"
          >
            international_results
          </Link>
          . Só têm golos (sem cantos, cartões nem remates).
        </p>
      )}
    </>
  );
}
