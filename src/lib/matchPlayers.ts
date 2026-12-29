// Pure model for the "Jogadores do jogo" block of the match report: parsing
// the SofaScore lineup (probable or confirmed) and the subset of player
// markets that can be read from match sheets + incidents (no shotmap needed).
import { goalkeeperMarkets, playerMarkets, type MarketRow, type PlayerGame } from "./playerStats";

export interface MatchLineupPlayer {
  id: number;
  name: string;
  shortName: string;
  position: string;
  jersey: string | null;
  teamId: number | null;
  isHome: boolean;
}

export interface MatchLineup {
  confirmed: boolean;
  home: MatchLineupPlayer[];
  away: MatchLineupPlayer[];
}

export interface MatchPlayerRow extends MatchLineupPlayer {
  // Newest first, only games with a player sheet and minutes played.
  games: PlayerGame[];
}

export interface MatchPlayersLoad {
  confirmed: boolean;
  players: MatchPlayerRow[];
  stale: boolean;
  consideredEvents: number;
  maxGames: number;
  // Tournament of this match, for the "só esta competição" filter.
  mainTournamentId: number | null;
  mainTournamentName: string | null;
}

// The match table deliberately skips body-part/xG markets (they need the
// per-event shotmap read); the full player page has those.
export const MATCH_MARKET_GROUPS = ["Faltas", "Remates", "Cartões"] as const;
export const MATCH_DEFAULT_MARKET = "1+ remate à baliza";
export const MATCH_GOALKEEPER_GROUP = "Guarda-redes";
export const MATCH_GK_DEFAULT_MARKET = "1+ defesa";

type Json = Record<string, unknown>;
const obj = (x: unknown): Json | null =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Json) : null;
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const int = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  return null;
};
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function parseSide(root: Json, side: "home" | "away"): MatchLineupPlayer[] {
  const sideObj = obj(root[side]);
  const out: MatchLineupPlayer[] = [];
  const seen = new Set<number>();
  for (const item of arr(sideObj?.players)) {
    const row = obj(item);
    if (!row) continue;
    if (row.substitute === true) continue;
    const p = obj(row.player);
    const id = int(p?.id);
    if (id === null || seen.has(id)) continue;
    const name = str(p?.name) || str(p?.shortName);
    if (!name) continue;
    seen.add(id);
    const jerseyRaw = p?.jerseyNumber ?? p?.shirtNumber ?? row.jerseyNumber ?? row.shirtNumber;
    out.push({
      id,
      name,
      shortName: str(p?.shortName) || name,
      position: str(row.position) || str(p?.position),
      jersey: jerseyRaw === null || jerseyRaw === undefined ? null : String(jerseyRaw),
      teamId: int(row.teamId),
      isHome: side === "home",
    });
  }
  return out;
}

// `/event/{id}/lineups` returns the predicted XI with confirmed:false before
// kick-off and the real XI with confirmed:true once known. Substitutes are
// dropped here; both lists can be empty when SofaScore has no lineup yet.
export function parseMatchLineup(body: unknown): MatchLineup | null {
  const root = obj(body);
  if (!root) return null;
  const home = parseSide(root, "home");
  const away = parseSide(root, "away");
  if (home.length === 0 && away.length === 0) return null;
  return { confirmed: root.confirmed === true, home, away };
}

export function matchMarketRows(games: PlayerGame[]): MarketRow[] {
  const groups = new Set<string>(MATCH_MARKET_GROUPS);
  return playerMarkets(games).filter((r) => groups.has(r.group));
}

// Goalkeeper-specific markets for the match-report block (saves, clean sheet,
// goals conceded, penalty saves...). Same frequency/fair-odd shape.
export function matchGoalkeeperMarketRows(games: PlayerGame[]): MarketRow[] {
  return goalkeeperMarkets(games);
}

// Bookmaker decimal odd typed by hand: accepts both "1.85" and "1,85".
// Rejects empty, <= 1 and anything not a number.
export function parseBookOdd(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (!s) return null;
  const v = Number(s);
  if (!Number.isFinite(v) || v <= 1) return null;
  return v;
}

// EV per unit staked (rate * odd - 1) and probability edge in percentage
// points (rate - 1/odd). Null until a valid odd and a non-empty sample exist.
export function bookOddValue(
  rate: number,
  sample: number,
  odd: number | null
): { ev: number; edge: number } | null {
  if (sample <= 0 || odd === null || odd <= 1) return null;
  return { ev: rate * odd - 1, edge: rate - 1 / odd };
}
