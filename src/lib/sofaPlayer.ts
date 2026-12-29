// Player analysis loader: player sheet, current-season totals, and the last 20
// finished games with that player's own match line (lineups), shot split
// (shotmap: left/right/head, outcomes, xG) and cards (incidents). Every
// finished game's reads are cached 30 days by event, so the same game is read
// once for every player analysed; headers/list refresh faster (6 h - 7 days).
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sofaRaw, ScraperOffline, ScraperBlocked } from "./sofaRaw";
import { cachedRead, lisbonParts, type StaleTracker } from "./sofaHistory";
import { DAY_MS, HOUR_MS } from "./sofaCache";
import {
  summarizeSeason,
  type PlayerGame,
  type PlayerInfo,
  type PlayerSeasonRow,
  type PlayerSeasonSummary,
} from "./playerStats";
import {
  parseMatchLineup,
  type MatchLineup,
  type MatchPlayersLoad,
} from "./matchPlayers";

type Json = Record<string, unknown>;
const obj = (x: unknown): Json | null =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Json) : null;
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const int = (v: unknown): number | null => {
  const n = num(v);
  return n === null ? null : Math.trunc(n);
};
const str = (v: unknown): string => (typeof v === "string" ? v : "");

// The local scraper occasionally answers one 502 "blocked" while it reloads
// its SofaScore page, then the next call succeeds. One short retry avoids
// turning that transient miss into a whole empty page; a real outage still
// fails on the second attempt.
async function retryBlocked<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!(err instanceof ScraperBlocked)) throw err;
    await new Promise((resolve) => setTimeout(resolve, 700));
    return fn();
  }
}

// Two teammates' histories share most of their match events. Without this
// map, parallel players miss the cache at the same moment and hit SofaScore
// twice for the same lineup/shotmap/incidents read.
const inFlight = new Map<string, Promise<unknown>>();

function readCached<T>(
  supabase: SupabaseClient,
  userId: string,
  key: string,
  ttlMs: number,
  fetch: () => Promise<T | null>,
  tracker?: StaleTracker,
  valid?: (v: unknown) => boolean
): Promise<T | null> {
  const k = `${userId}|${key}`;
  const running = inFlight.get(k);
  if (running) return running as Promise<T | null>;
  let p: Promise<T | null>;
  p = retryBlocked(() => cachedRead<T>(supabase, userId, key, ttlMs, fetch, tracker, valid)).finally(() => {
    if (inFlight.get(k) === p) inFlight.delete(k);
  });
  inFlight.set(k, p);
  return p;
}

function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(size, Math.max(1, items.length)) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  });
  return Promise.all(workers).then(() => out);
}

export interface PlayerLoad {
  info: PlayerInfo;
  season: PlayerSeasonSummary | null;
  games: PlayerGame[];
  // How many recent finished games were checked and why some are out of the
  // sample (never counted as zero).
  considered: number;
  missingSheet: number;
  didNotPlay: number;
  mainTournamentId: number | null;
  mainTournamentName: string | null;
  stale: boolean;
}

export async function loadSofaPlayer(
  supabase: SupabaseClient,
  userId: string,
  playerId: number
): Promise<PlayerLoad | null> {
  const tracker: StaleTracker = { stale: false };
  const [info, events, seasonRows] = await Promise.all([
    playerInfo(supabase, userId, playerId, tracker),
    playerEvents(supabase, userId, playerId, tracker).catch(() => null),
    playerSeasonRows(supabase, userId, playerId, tracker).catch(() => null),
  ]);
  if (!info) return null;

  const consideredEvents = (events ?? []).slice(0, 20);
  const mainSeasonRow = seasonRows?.find(
    (r) => r.tournamentId === info.mainTournamentId && r.stats.minutes > 0
  );
  const preferredYear = mainSeasonRow?.year ?? consideredEvents[0]?.seasonYear ?? "";
  const season = seasonRows ? summarizeSeason(seasonRows, preferredYear) : null;
  const { games, missingSheet, didNotPlay } = await playerGamesForEvents(
    supabase,
    userId,
    playerId,
    info.teamId,
    consideredEvents,
    tracker
  );

  return {
    info,
    season,
    games,
    considered: consideredEvents.length,
    missingSheet,
    didNotPlay,
    mainTournamentId: info.mainTournamentId,
    mainTournamentName: info.mainTournamentName,
    stale: tracker.stale,
  };
}

// Reads one player's match line for the given finished events. `withShots`
// can be turned off for the match-report table, which only needs sheet stats
// and cards (saves a shotmap read per event).
async function playerGamesForEvents(
  supabase: SupabaseClient,
  userId: string,
  playerId: number,
  fallbackTeamId: number | null,
  events: SlimPlayerEvent[],
  tracker: StaleTracker,
  opts: { maxGames?: number; withShots?: boolean } = {}
): Promise<{ games: PlayerGame[]; missingSheet: number; didNotPlay: number }> {
  const withShots = opts.withShots !== false;
  const results = await pool(events, 4, async (ev) => {
    const lineup = await eventLineups(supabase, userId, ev.id, tracker).catch((err) => {
      if (err instanceof ScraperOffline) throw err;
      return { players: null };
    });
    if (lineup.players === null) return { kind: "missing" as const };
    const row = lineup.players[String(playerId)];
    if (!row) return { kind: "didNotPlay" as const };
    if (row.minutes === null || row.minutes <= 0) return { kind: "didNotPlay" as const };

    // Which side played for: use the lineup row's team id (survives transfers
    // better than the player's current club).
    const teamId = row.teamId ?? fallbackTeamId;
    let isHome = true;
    if (teamId !== null && ev.homeId !== null) isHome = teamId === ev.homeId;
    else if (teamId !== null && ev.awayId !== null) isHome = teamId !== ev.awayId;
    const opponent = isHome ? ev.awayName : ev.homeName;
    const scoreFor = isHome ? ev.hg : ev.ag;
    const scoreAgainst = isHome ? ev.ag : ev.hg;

    const [cardsData, shotsData] = await Promise.all([
      eventCards(supabase, userId, ev.id, tracker).catch((err) => {
        if (err instanceof ScraperOffline) throw err;
        return { byPlayer: null };
      }),
      !withShots
        ? Promise.resolve({ byPlayer: {} as Record<string, ShotAgg> })
        : row.totalShots === 0
          ? Promise.resolve({ byPlayer: { [String(playerId)]: ZERO_SHOTS } as Record<string, ShotAgg> })
          : eventShotAgg(supabase, userId, ev.id, tracker).catch((err) => {
              if (err instanceof ScraperOffline) throw err;
              return { byPlayer: {} as Record<string, ShotAgg> };
            }),
    ]);
    const cards = cardsData.byPlayer ? (cardsData.byPlayer[String(playerId)] ?? { yellow: 0, red: 0 }) : null;
    const shot = shotsData.byPlayer[String(playerId)] ?? null;

    const game: PlayerGame = {
      eventId: ev.id,
      date: ev.date,
      timestamp: ev.start,
      tournament: ev.tournamentName,
      tournamentId: ev.tournamentId,
      seasonYear: ev.seasonYear,
      isHome,
      opponent,
      scoreFor,
      scoreAgainst,
      started: row.started,
      minutes: row.minutes,
      fouls: row.fouls ?? 0,
      wasFouled: row.wasFouled ?? 0,
      shots: row.totalShots ?? 0,
      shotsOnTarget: row.onTarget ?? 0,
      shotsOffTarget: row.offTarget ?? 0,
      shotsBlocked: row.blocked ?? 0,
      hitWoodwork: row.hitWoodwork ?? 0,
      goals: row.goals ?? 0,
      assists: row.assists ?? 0,
      duelsWon: row.duelsWon ?? 0,
      duelsLost: row.duelsLost ?? 0,
      tackles: row.tackles ?? 0,
      interceptions: row.interceptions ?? 0,
      dribblesWon: row.dribblesWon ?? 0,
      passes: row.passes ?? 0,
      passesAccurate: row.passesAccurate ?? 0,
      rating: row.rating,
      leftFoot: shot ? shot.l : null,
      rightFoot: shot ? shot.r : null,
      head: shot ? shot.h : null,
      shotGoals: shot ? shot.goal : null,
      shotSaves: shot ? shot.save : null,
      shotMisses: shot ? shot.miss : null,
      shotBlocks: shot ? shot.block : null,
      shotPosts: shot ? shot.post : null,
      xg: shot ? shot.xg : null,
      yellow: cards ? cards.yellow : null,
      red: cards ? cards.red : null,
      saves: row.saves,
      goalsConceded: row.goalsConceded,
      penaltySave: row.penaltySave,
      penaltyFaced: row.penaltyFaced,
      highClaims: row.highClaims,
      punches: row.punches,
      savedInsideBox: row.savedInsideBox,
      goalsPrevented: row.goalsPrevented,
    };
    return { kind: "game" as const, game };
  });

  const all = results
    .flatMap((r) => (r.kind === "game" ? [r.game] : []))
    .sort((a, b) => b.timestamp - a.timestamp);
  const games = opts.maxGames !== undefined ? all.slice(0, opts.maxGames) : all;
  const missingSheet = results.filter((r) => r.kind === "missing").length;
  const didNotPlay = results.filter((r) => r.kind === "didNotPlay").length;
  return { games, missingSheet, didNotPlay };
}

// ---- match report: probable/confirmed lineups + player market samples -----

const MATCH_LINEUP_TTL = 30 * 60_000;
// Read enough history so the venue/competition filters still have up to ten
// games after filtering (the table offers 5/10/15/20).
const MATCH_EVENTS = 20;
const MATCH_GAMES = 20;

async function matchLineup(
  supabase: SupabaseClient,
  userId: string,
  eventId: number,
  tracker: StaleTracker
): Promise<MatchLineup | null> {
  const key = `matchlineup:${eventId}`;
  return readCached<MatchLineup>(
    supabase,
    userId,
    key,
    MATCH_LINEUP_TTL,
    async () => parseMatchLineup(await sofaRaw<unknown>(`/event/${eventId}/lineups`)),
    tracker,
    (v): boolean => !!v && typeof v === "object" && Array.isArray((v as MatchLineup).home)
  );
}

interface MatchEventMeta {
  tournamentId: number | null;
  tournamentName: string | null;
}

async function matchEventMeta(
  supabase: SupabaseClient,
  userId: string,
  eventId: number,
  tracker: StaleTracker
): Promise<MatchEventMeta | null> {
  const key = `matchevent:${eventId}`;
  return readCached<MatchEventMeta>(
    supabase,
    userId,
    key,
    30 * DAY_MS,
    async () => {
      const body = await sofaRaw<unknown>(`/event/${eventId}`);
      const root = obj(body);
      const event = obj(root?.event) ?? root;
      if (!event) return null;
      const tournament = obj(event.tournament) ?? {};
      const unique = obj(tournament.uniqueTournament) ?? {};
      const name = str(unique.name) || str(tournament.name);
      if (!name) return null;
      return {
        tournamentId: int(unique.id) ?? int(tournament.id),
        tournamentName: name,
      };
    },
    tracker,
    (v): boolean => !!v && typeof v === "object" && "tournamentId" in (v as Record<string, unknown>)
  );
}

// Loads the predicted/confirmed XI for an upcoming match and, for each
// starter, the last up-to-10 games with a player sheet (fouls, shots, goals,
// cards). Shared events are fetched once and cached 30 days, so the second
// visit or a teammate's page reuses everything.
export async function loadMatchPlayers(
  supabase: SupabaseClient,
  userId: string,
  eventId: number
): Promise<MatchPlayersLoad | null> {
  const tracker: StaleTracker = { stale: false };
  const [lineup, meta] = await Promise.all([
    matchLineup(supabase, userId, eventId, tracker),
    matchEventMeta(supabase, userId, eventId, tracker).catch((err) => {
      if (err instanceof ScraperOffline) throw err;
      return null;
    }),
  ]);
  if (!lineup) return null;
  const mainTournamentId = meta?.tournamentId ?? null;
  const mainTournamentName = meta?.tournamentName ?? null;
  const starters = [...lineup.home, ...lineup.away];
  if (starters.length === 0) {
    return {
      confirmed: lineup.confirmed,
      players: [],
      stale: tracker.stale,
      consideredEvents: MATCH_EVENTS,
      maxGames: MATCH_GAMES,
      mainTournamentId,
      mainTournamentName,
    };
  }
  const players = await pool(starters, 3, async (p) => {
    const events = await playerEvents(supabase, userId, p.id, tracker).catch((err) => {
      if (err instanceof ScraperOffline) throw err;
      return [];
    });
    const considered = events.slice(0, MATCH_EVENTS);
    const { games } = await playerGamesForEvents(supabase, userId, p.id, p.teamId, considered, tracker, {
      maxGames: MATCH_GAMES,
      withShots: false,
    });
    return { ...p, games };
  });
  return {
    confirmed: lineup.confirmed,
    players,
    stale: tracker.stale,
    consideredEvents: MATCH_EVENTS,
    maxGames: MATCH_GAMES,
    mainTournamentId,
    mainTournamentName,
  };
}

// ---- player header / list / season stats ----------------------------------

async function playerInfo(
  supabase: SupabaseClient,
  userId: string,
  playerId: number,
  tracker: StaleTracker
): Promise<PlayerInfo | null> {
  const key = `player:info:${playerId}`;
  const data = await readCached<PlayerInfo>(
    supabase,
    userId,
    key,
    7 * DAY_MS,
    async () => {
      const body = await sofaRaw<unknown>(`/player/${playerId}`);
      const root = obj(body);
      const p = obj(root?.player) ?? root;
      if (!p) return null;
      const id = int(p.id) ?? playerId;
      const name = str(p.name) || str(p.shortName);
      if (!name) return null;
      const team = obj(p.team) ?? {};
      const teamTournament = obj(team.primaryUniqueTournament) ?? obj(obj(team.tournament)?.uniqueTournament) ?? {};
      const country = obj(p.country);
      const jerseyRaw = p.jerseyNumber ?? p.shirtNumber;
      return {
        id,
        name,
        shortName: str(p.shortName) || name,
        teamName: str(team.name) || str(team.shortName),
        teamId: int(team.id),
        position: str(p.position),
        positions: arr(p.positionsDetailed).map(str).filter(Boolean),
        jersey: jerseyRaw === null || jerseyRaw === undefined ? null : String(jerseyRaw),
        height: num(p.height),
        preferredFoot: str(p.preferredFoot) || null,
        birthTimestamp: int(p.dateOfBirthTimestamp),
        country: str(country?.name) || null,
        mainTournamentId: int(teamTournament.id),
        mainTournamentName: str(teamTournament.name) || null,
      };
    },
    tracker,
    (v): boolean => !!v && typeof v === "object" && typeof (v as PlayerInfo).name === "string"
  );
  return data;
}

interface SlimPlayerEvent {
  id: number;
  start: number;
  date: string;
  tournamentId: number | null;
  tournamentName: string;
  seasonId: number | null;
  seasonYear: string;
  homeId: number | null;
  homeName: string;
  awayId: number | null;
  awayName: string;
  hg: number | null;
  ag: number | null;
}

async function playerEvents(
  supabase: SupabaseClient,
  userId: string,
  playerId: number,
  tracker: StaleTracker
): Promise<SlimPlayerEvent[]> {
  const key = `player:events:${playerId}`;
  const data = await readCached<{ events: SlimPlayerEvent[] }>(
    supabase,
    userId,
    key,
    6 * HOUR_MS,
    async () => {
      const body = await sofaRaw<unknown>(`/player/${playerId}/events/last/0`);
      const out: SlimPlayerEvent[] = [];
      for (const item of arr(obj(body)?.events)) {
        const e = obj(item);
        if (!e) continue;
        if (str(obj(e.status)?.type) !== "finished") continue;
        const id = int(e.id);
        const start = int(e.startTimestamp);
        if (id === null || start === null) continue;
        const home = obj(e.homeTeam) ?? {};
        const away = obj(e.awayTeam) ?? {};
        const hs = obj(e.homeScore);
        const as = obj(e.awayScore);
        const season = obj(e.season) ?? {};
        const tour = obj(e.tournament) ?? {};
        const ut = obj(tour.uniqueTournament) ?? {};
        out.push({
          id,
          start,
          date: lisbonParts(start).date,
          tournamentId: int(ut.id) ?? int(tour.id),
          tournamentName: str(tour.name) || str(ut.name),
          seasonId: int(season.id),
          seasonYear: str(season.year) || str(e.year),
          homeId: int(home.id),
          homeName: str(home.name),
          awayId: int(away.id),
          awayName: str(away.name),
          hg: int(hs?.display) ?? int(hs?.current),
          ag: int(as?.display) ?? int(as?.current),
        });
      }
      out.sort((a, b) => b.start - a.start);
      return { events: out };
    },
    tracker,
    (v): boolean => !!v && typeof v === "object" && Array.isArray((v as { events?: unknown }).events)
  );
  return data?.events ?? [];
}

async function playerSeasonRows(
  supabase: SupabaseClient,
  userId: string,
  playerId: number,
  tracker: StaleTracker
): Promise<PlayerSeasonRow[]> {
  const key = `player:seasons:v2:${playerId}`;
  const data = await readCached<{ rows: PlayerSeasonRow[] }>(
    supabase,
    userId,
    key,
    6 * HOUR_MS,
    async () => {
      const body = await sofaRaw<unknown>(`/player/${playerId}/statistics`);
      const rows: PlayerSeasonRow[] = [];
      for (const item of arr(obj(body)?.seasons)) {
        const e = obj(item);
        if (!e) continue;
        const st = obj(e.statistics) ?? {};
        const ut = obj(e.uniqueTournament) ?? {};
        const season = obj(e.season) ?? {};
        const year = str(e.year) || str(season.year);
        if (!year) continue;
        rows.push({
          year,
          tournamentId: int(ut.id),
          tournamentName: str(ut.name),
          seasonId: int(season.id),
          stats: {
            appearances: int(st.appearances) ?? 0,
            minutes: int(st.minutesPlayed) ?? 0,
            goals: int(st.goals) ?? 0,
            assists: int(st.assists) ?? 0,
            shots: int(st.totalShots) ?? 0,
            shotsOnTarget: int(st.shotsOnTarget) ?? 0,
            fouls: int(st.fouls) ?? 0,
            wasFouled: int(st.wasFouled) ?? 0,
            yellow: int(st.yellowCards) ?? 0,
            red: int(st.redCards) ?? int(st.directRedCards) ?? 0,
            xg: num(st.expectedGoals) ?? 0,
            saves: int(st.saves) ?? 0,
            cleanSheets: int(st.cleanSheet) ?? 0,
            goalsConceded: int(st.goalsConceded) ?? 0,
            goalsPrevented: num(st.goalsPrevented) ?? 0,
            highClaims: int(st.highClaims) ?? 0,
            punches: int(st.punches) ?? 0,
            penaltySaves: int(st.penaltySave) ?? 0,
            penaltyFaced: int(st.penaltyFaced) ?? 0,
          },
        });
      }
      return { rows };
    },
    tracker,
    (v): boolean => !!v && typeof v === "object" && Array.isArray((v as { rows?: unknown }).rows)
  );
  return data?.rows ?? [];
}

// ---- per-event caches -----------------------------------------------------

interface LineupRow {
  teamId: number | null;
  position: string | null;
  started: boolean;
  minutes: number | null;
  fouls: number | null;
  wasFouled: number | null;
  totalShots: number | null;
  onTarget: number | null;
  offTarget: number | null;
  blocked: number | null;
  hitWoodwork: number | null;
  goals: number | null;
  assists: number | null;
  duelsWon: number | null;
  duelsLost: number | null;
  tackles: number | null;
  interceptions: number | null;
  dribblesWon: number | null;
  passes: number | null;
  passesAccurate: number | null;
  rating: number | null;
  // Goalkeeper sheet stats, only stored when position === "G".
  saves: number | null;
  goalsConceded: number | null;
  penaltySave: number | null;
  penaltyFaced: number | null;
  highClaims: number | null;
  punches: number | null;
  savedInsideBox: number | null;
  goalsPrevented: number | null;
}

interface LineupCache {
  players: Record<string, LineupRow> | null;
}

async function eventLineups(
  supabase: SupabaseClient,
  userId: string,
  eventId: number,
  tracker: StaleTracker
): Promise<LineupCache> {
  // v2 adds position and goalkeeper sheet stats; old cached rows lack them.
  const key = `lineup:v2:${eventId}`;
  const data = await readCached<LineupCache>(
    supabase,
    userId,
    key,
    30 * DAY_MS,
    async () => {
      const body = await sofaRaw<unknown>(`/event/${eventId}/lineups`);
      if (!body) return { players: null };
      const players: Record<string, LineupRow> = {};
      for (const side of ["home", "away"]) {
        const root = obj((obj(body) ?? {})[side]);
        for (const item of arr(root?.players)) {
          const p = obj(item);
          if (!p) continue;
          const player = obj(p.player) ?? {};
          const id = int(player.id);
          if (id === null) continue;
          const st = obj(p.statistics);
          const position = str(p.position) || str(player.position) || null;
          const isKeeper = position === "G";
          players[String(id)] = {
            teamId: int(p.teamId),
            position,
            started: p.substitute !== true,
            minutes: st ? int(st.minutesPlayed) : null,
            fouls: st ? int(st.fouls) : null,
            wasFouled: st ? int(st.wasFouled) : null,
            totalShots: st ? int(st.totalShots) : null,
            onTarget: st ? int(st.onTargetScoringAttempt) : null,
            offTarget: st ? int(st.shotOffTarget) : null,
            blocked: st ? int(st.blockedScoringAttempt) : null,
            hitWoodwork: st ? int(st.hitWoodwork) : null,
            goals: st ? int(st.goals) : null,
            assists: st ? int(st.goalAssist) : null,
            duelsWon: st ? int(st.duelWon) : null,
            duelsLost: st ? int(st.duelLost) : null,
            tackles: st ? int(st.totalTackle) : null,
            interceptions: st ? int(st.interceptionWon) : null,
            dribblesWon: st ? int(st.wonContest) : null,
            passes: st ? int(st.totalPass) : null,
            passesAccurate: st ? int(st.accuratePass) : null,
            rating: st ? num(st.rating) : null,
            saves: st && isKeeper ? int(st.saves) : null,
            goalsConceded: st && isKeeper ? int(st.goalsConceded) : null,
            penaltySave: st && isKeeper ? int(st.penaltySave) : null,
            penaltyFaced: st && isKeeper ? int(st.penaltyFaced) : null,
            highClaims: st && isKeeper ? int(st.goodHighClaim) : null,
            punches: st && isKeeper ? int(st.punches) : null,
            savedInsideBox: st && isKeeper ? int(st.savedShotsFromInsideTheBox) : null,
            goalsPrevented: st && isKeeper ? num(st.goalsPrevented) : null,
          };
        }
      }
      return { players };
    },
    tracker,
    (v): boolean => !!v && typeof v === "object" && "players" in (v as Record<string, unknown>)
  );
  return data ?? { players: null };
}

interface ShotAgg {
  l: number;
  r: number;
  h: number;
  goal: number;
  save: number;
  miss: number;
  block: number;
  post: number;
  xg: number | null;
}

const ZERO_SHOTS: ShotAgg = { l: 0, r: 0, h: 0, goal: 0, save: 0, miss: 0, block: 0, post: 0, xg: 0 };

interface ShotCache {
  byPlayer: Record<string, ShotAgg>;
}

async function eventShotAgg(
  supabase: SupabaseClient,
  userId: string,
  eventId: number,
  tracker: StaleTracker
): Promise<ShotCache> {
  const key = `playershots:${eventId}`;
  const data = await readCached<ShotCache>(
    supabase,
    userId,
    key,
    30 * DAY_MS,
    async () => {
      const body = await sofaRaw<unknown>(`/event/${eventId}/shotmap`);
      const byPlayer: Record<string, ShotAgg> = {};
      let xgSeen = new Set<string>();
      for (const item of arr(obj(body)?.shotmap)) {
        const s = obj(item);
        if (!s) continue;
        const p = obj(s.player);
        const id = p ? int(p.id) : null;
        if (id === null) continue;
        const k = String(id);
        const agg =
          byPlayer[k] ??
          (byPlayer[k] = { l: 0, r: 0, h: 0, goal: 0, save: 0, miss: 0, block: 0, post: 0, xg: 0 });
        const part = str(s.bodyPart).toLowerCase();
        if (part === "left-foot") agg.l += 1;
        else if (part === "right-foot") agg.r += 1;
        else if (part === "head") agg.h += 1;
        const type = str(s.shotType).toLowerCase();
        if (type === "goal") agg.goal += 1;
        else if (type === "save") agg.save += 1;
        else if (type === "miss") agg.miss += 1;
        else if (type === "block") agg.block += 1;
        else if (type === "post") agg.post += 1;
        const xg = num(s.xg);
        if (xg !== null) {
          agg.xg = (agg.xg ?? 0) + xg;
          xgSeen.add(k);
        }
      }
      for (const k of Object.keys(byPlayer)) {
        if (!xgSeen.has(k)) byPlayer[k].xg = null;
      }
      return { byPlayer };
    },
    tracker,
    (v): boolean => !!v && typeof v === "object" && !!obj((v as { byPlayer?: unknown }).byPlayer)
  );
  return data ?? { byPlayer: {} };
}

interface CardAgg {
  yellow: number;
  red: number;
}
interface CardCache {
  byPlayer: Record<string, CardAgg> | null;
}

async function eventCards(
  supabase: SupabaseClient,
  userId: string,
  eventId: number,
  tracker: StaleTracker
): Promise<CardCache> {
  const key = `playercards:${eventId}`;
  const data = await readCached<CardCache>(
    supabase,
    userId,
    key,
    30 * DAY_MS,
    async () => {
      const body = await sofaRaw<unknown>(`/event/${eventId}/incidents`);
      const incidents = obj(body)?.incidents;
      if (!Array.isArray(incidents)) return { byPlayer: null };
      const raw = incidents;
      const byPlayer: Record<string, CardAgg> = {};
      for (const item of raw) {
        const inc = obj(item);
        if (!inc) continue;
        if (!str(inc.incidentType).toLowerCase().includes("card")) continue;
        const cls = str(inc.incidentClass).toLowerCase();
        const isYellow = cls.includes("yellow");
        const isRed = cls.includes("red");
        if (!isYellow && !isRed) continue;
        const p = obj(inc.player);
        const id = p ? int(p.id) : null;
        if (id === null) continue;
        const agg = (byPlayer[String(id)] ??= { yellow: 0, red: 0 });
        if (isYellow) agg.yellow += 1;
        if (isRed) agg.red += 1;
      }
      return { byPlayer };
    },
    tracker,
    (v): boolean =>
      !!v && typeof v === "object" && "byPlayer" in (v as Record<string, unknown>)
  );
  return data ?? { byPlayer: null };
}
