// Pure model of the player-analysis page: one shape per played game, the
// season summary and the market-frequency rows (how often a line happened,
// and the fair odd it implies). No I/O here so the maths can be tested.

export interface PlayerInfo {
  id: number;
  name: string;
  shortName: string;
  teamName: string;
  teamId: number | null;
  position: string;
  positions: string[];
  jersey: string | null;
  height: number | null;
  preferredFoot: string | null;
  birthTimestamp: number | null;
  country: string | null;
  mainTournamentId: number | null;
  mainTournamentName: string | null;
}

export interface PlayerGame {
  eventId: number;
  date: string; // YYYY-MM-DD, Europe/Lisbon
  timestamp: number;
  tournament: string;
  tournamentId: number | null;
  seasonYear: string;
  isHome: boolean;
  opponent: string;
  scoreFor: number | null;
  scoreAgainst: number | null;
  started: boolean;
  minutes: number;
  fouls: number;
  wasFouled: number;
  shots: number;
  shotsOnTarget: number;
  shotsOffTarget: number;
  shotsBlocked: number;
  hitWoodwork: number;
  goals: number;
  assists: number;
  duelsWon: number;
  duelsLost: number;
  tackles: number;
  interceptions: number;
  dribblesWon: number;
  passes: number;
  passesAccurate: number;
  rating: number | null;
  // From the shotmap (null when that game has no shotmap: those games stay out
  // of the body-part/outcome rates instead of counting as zero).
  leftFoot: number | null;
  rightFoot: number | null;
  head: number | null;
  shotGoals: number | null;
  shotSaves: number | null;
  shotMisses: number | null;
  shotBlocks: number | null;
  shotPosts: number | null;
  xg: number | null;
  // From the incidents (null when that game has no incidents feed).
  yellow: number | null;
  red: number | null;
  // Goalkeeper sheet stats: only filled for players whose lineup position is
  // "G" (null for outfielders and for old games without a keeper sheet, so
  // those games stay out of the goalkeeper markets instead of counting zero).
  saves: number | null;
  goalsConceded: number | null;
  penaltySave: number | null;
  penaltyFaced: number | null;
  highClaims: number | null;
  punches: number | null;
  savedInsideBox: number | null;
  goalsPrevented: number | null;
}

export interface PlayerSeasonStats {
  appearances: number;
  minutes: number;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  fouls: number;
  wasFouled: number;
  yellow: number;
  red: number;
  xg: number;
  // Goalkeeper season totals (zero for outfielders).
  saves: number;
  cleanSheets: number;
  goalsConceded: number;
  goalsPrevented: number;
  highClaims: number;
  punches: number;
  penaltySaves: number;
  penaltyFaced: number;
}

export interface PlayerSeasonRow {
  year: string;
  tournamentId: number | null;
  tournamentName: string;
  seasonId: number | null;
  stats: PlayerSeasonStats;
}

export interface PlayerSeasonSummary extends PlayerSeasonStats {
  year: string;
  tournaments: string[];
}

export interface MarketRow {
  group: string;
  label: string;
  sample: number;
  hits: number;
  rate: number;
  fair: number | null;
}

export interface PlayerFilters {
  lastN: number;
  venue: "all" | "home" | "away";
  competition: "all" | "main";
  mainTournamentId: number | null;
}

// Newest first, venue and competition first, then the last-N cap (so "últimos
// 10 em casa" means ten home games, within the loaded window).
export function filterPlayerGames(games: PlayerGame[], f: PlayerFilters): PlayerGame[] {
  const byVenue = games.filter((g) => f.venue === "all" || (f.venue === "home" ? g.isHome : !g.isHome));
  const byComp = byVenue.filter(
    (g) => f.competition === "all" || f.mainTournamentId === null || g.tournamentId === f.mainTournamentId
  );
  return byComp.slice(0, Math.max(0, f.lastN));
}

// Aggregates every tournament row of one season year (e.g. "26/27": league +
// cups + Europe). Falls back to the first available year when the preferred
// one is missing.
export function summarizeSeason(rows: PlayerSeasonRow[], preferredYear?: string): PlayerSeasonSummary | null {
  if (rows.length === 0) return null;
  const years = new Map<string, PlayerSeasonRow[]>();
  for (const r of rows) {
    if (!r.year) continue;
    const list = years.get(r.year) ?? [];
    list.push(r);
    years.set(r.year, list);
  }
  if (years.size === 0) return null;
  const year =
    preferredYear && years.has(preferredYear)
      ? preferredYear
      : rows.find((r) => years.has(r.year))!.year;
  const picked = years.get(year) ?? [];
  const out: PlayerSeasonSummary = {
    year,
    tournaments: [],
    appearances: 0,
    minutes: 0,
    goals: 0,
    assists: 0,
    shots: 0,
    shotsOnTarget: 0,
    fouls: 0,
    wasFouled: 0,
    yellow: 0,
    red: 0,
    xg: 0,
    saves: 0,
    cleanSheets: 0,
    goalsConceded: 0,
    goalsPrevented: 0,
    highClaims: 0,
    punches: 0,
    penaltySaves: 0,
    penaltyFaced: 0,
  };
  for (const r of picked) {
    const s = r.stats;
    out.appearances += s.appearances;
    out.minutes += s.minutes;
    out.goals += s.goals;
    out.assists += s.assists;
    out.shots += s.shots;
    out.shotsOnTarget += s.shotsOnTarget;
    out.fouls += s.fouls;
    out.wasFouled += s.wasFouled;
    out.yellow += s.yellow;
    out.red += s.red;
    out.xg += s.xg;
    out.saves += s.saves;
    out.cleanSheets += s.cleanSheets;
    out.goalsConceded += s.goalsConceded;
    out.goalsPrevented += s.goalsPrevented;
    out.highClaims += s.highClaims;
    out.punches += s.punches;
    out.penaltySaves += s.penaltySaves;
    out.penaltyFaced += s.penaltyFaced;
    if (r.tournamentName && !out.tournaments.includes(r.tournamentName)) {
      out.tournaments.push(r.tournamentName);
    }
  }
  return out;
}

function row(
  group: string,
  label: string,
  games: PlayerGame[],
  hit: (g: PlayerGame) => boolean | null
): MarketRow {
  let sample = 0;
  let hits = 0;
  for (const g of games) {
    const v = hit(g);
    if (v === null) continue;
    sample += 1;
    if (v) hits += 1;
  }
  const rate = sample > 0 ? hits / sample : 0;
  return { group, label, sample, hits, rate, fair: rate > 0 ? 1 / rate : null };
}

export function playerMarkets(games: PlayerGame[]): MarketRow[] {
  return [
    row("Faltas", "1+ falta cometida", games, (g) => g.fouls >= 1),
    row("Faltas", "2+ faltas cometidas", games, (g) => g.fouls >= 2),
    row("Faltas", "3+ faltas cometidas", games, (g) => g.fouls >= 3),
    row("Faltas", "1+ falta sofrida", games, (g) => g.wasFouled >= 1),
    row("Faltas", "2+ faltas sofridas", games, (g) => g.wasFouled >= 2),
    row("Remates", "1+ remate", games, (g) => g.shots >= 1),
    row("Remates", "2+ remates", games, (g) => g.shots >= 2),
    row("Remates", "3+ remates", games, (g) => g.shots >= 3),
    row("Remates", "1+ remate à baliza", games, (g) => g.shotsOnTarget >= 1),
    row("Remates", "2+ remates à baliza", games, (g) => g.shotsOnTarget >= 2),
    row("Remates", "1+ golo", games, (g) => g.goals >= 1),
    row("Pé e cabeça", "1+ remate de pé esquerdo", games, (g) => (g.leftFoot === null ? null : g.leftFoot >= 1)),
    row("Pé e cabeça", "2+ remates de pé esquerdo", games, (g) => (g.leftFoot === null ? null : g.leftFoot >= 2)),
    row("Pé e cabeça", "1+ remate de pé direito", games, (g) => (g.rightFoot === null ? null : g.rightFoot >= 1)),
    row("Pé e cabeça", "2+ remates de pé direito", games, (g) => (g.rightFoot === null ? null : g.rightFoot >= 2)),
    row("Pé e cabeça", "1+ remate de cabeça", games, (g) => (g.head === null ? null : g.head >= 1)),
    row("Cartões", "1+ cartão amarelo", games, (g) => (g.yellow === null ? null : g.yellow >= 1)),
  ];
}

// Goalkeeper-only markets. Games without keeper sheet stats (saves === null)
// are skipped per row, so the sample is the number of keeper sheets read.
export function goalkeeperMarkets(games: PlayerGame[]): MarketRow[] {
  const line = (label: string, hit: (g: PlayerGame) => boolean | null): MarketRow =>
    row("Guarda-redes", label, games, hit);
  const withSaves = (g: PlayerGame): number | null => g.saves;
  return [
    line("1+ defesa", (g) => (withSaves(g) === null ? null : g.saves! >= 1)),
    line("2+ defesas", (g) => (withSaves(g) === null ? null : g.saves! >= 2)),
    line("3+ defesas", (g) => (withSaves(g) === null ? null : g.saves! >= 3)),
    line("4+ defesas", (g) => (withSaves(g) === null ? null : g.saves! >= 4)),
    line("Jogo sem sofrer golos", (g) => (g.goalsConceded === null ? null : g.goalsConceded === 0)),
    line("1+ golo sofrido", (g) => (g.goalsConceded === null ? null : g.goalsConceded >= 1)),
    line("2+ golos sofridos", (g) => (g.goalsConceded === null ? null : g.goalsConceded >= 2)),
    line("1+ defesa de penalty", (g) => (g.penaltySave === null ? null : g.penaltySave >= 1)),
    line("1+ saída em cruzamento", (g) => (g.highClaims === null ? null : g.highClaims >= 1)),
    line("1+ soco", (g) => (g.punches === null ? null : g.punches >= 1)),
    line("1+ defesa dentro da área", (g) => (g.savedInsideBox === null ? null : g.savedInsideBox >= 1)),
  ];
}

// Games with keeper sheet stats (defesas/golos sofridos denominators).
export function goalkeeperSample(games: PlayerGame[]): PlayerGame[] {
  return games.filter((g) => g.saves !== null);
}

// Percentage of shots on target faced that the keeper saved:
// saves / (saves + goals conceded). Null without keeper data.
export function savePercentage(games: PlayerGame[]): number | null {
  let saves = 0;
  let conceded = 0;
  for (const g of games) {
    if (g.saves === null || g.goalsConceded === null) continue;
    saves += g.saves;
    conceded += g.goalsConceded;
  }
  const faced = saves + conceded;
  return faced > 0 ? saves / faced : null;
}

// Games with a shotmap (body parts/xG) and with an incidents feed (cards).
export function shotmapSample(games: PlayerGame[]): PlayerGame[] {
  return games.filter((g) => g.leftFoot !== null);
}
export function cardSample(games: PlayerGame[]): PlayerGame[] {
  return games.filter((g) => g.yellow !== null);
}

// Average of a counting stat per game or per 90 minutes. Null when there are
// no games (or no minutes for per-90).
export function average(games: PlayerGame[], pick: (g: PlayerGame) => number, mode: "game" | "90"): number | null {
  if (games.length === 0) return null;
  if (mode === "game") return games.reduce((n, g) => n + pick(g), 0) / games.length;
  const minutes = games.reduce((n, g) => n + g.minutes, 0);
  if (minutes <= 0) return null;
  return (games.reduce((n, g) => n + pick(g), 0) / minutes) * 90;
}

export function averageNullable(
  games: PlayerGame[],
  pick: (g: PlayerGame) => number | null,
  mode: "game" | "90"
): number | null {
  const withValue = games.filter((g) => pick(g) !== null);
  if (withValue.length === 0) return null;
  return average(
    withValue,
    (g) => pick(g) ?? 0,
    mode
  );
}
