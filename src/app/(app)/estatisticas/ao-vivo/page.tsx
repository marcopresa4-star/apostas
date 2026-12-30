import PageInfo from "@/components/PageInfo";
import Link from "next/link";
import { requireAdmin } from "@/lib/requireAdmin";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LEAGUES } from "@/lib/footballData";
import { createClient } from "@/lib/supabase/server";
import { cacheGetAny, cacheSet } from "@/lib/sofaCache";
import { loadMaps, seasonTeamNames, tournamentSeasons } from "@/lib/sofaHistory";
import { sofaRaw } from "@/lib/sofaRaw";
import { loadSofaLeague } from "@/lib/sofaLeague";
import { fetchSofaLiveNow } from "@/lib/sofaBoard";
import { findGameByNames } from "@/lib/liveMatch";
import { parseSofascoreId, parseSofascoreLiveList, type SofaLiveEntry } from "@/lib/sofascore";
import { gamesOf, summarize, type PlayedMatch, type TeamGame } from "@/lib/footballModel";
import { Suspense } from "react";
import EstatisticasTabs from "@/components/EstatisticasTabs";
import SofaLiveTable, { type SofaBoardDetail, type SofaBoardRings, type SofaBoardStats } from "@/components/SofaLiveTable";
import AoVivoFollow from "@/components/AoVivoFollow";
import Icon from "@/components/Icon";
import LiveWidgetsPanel from "@/components/LiveWidgetsPanel";
import UnfavButton from "@/components/UnfavButton";
import { Crest } from "@/components/ui";

const obj = (x: unknown): Record<string, unknown> | null =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null;

const RECENT = 5;
const form = (games: TeamGame[]) => games.slice(0, RECENT).map((g) => g.result);

// Last-5 averages per side (overall scored/conceded, venue split, BTTS
// share): the rings on the board. Null when there is nothing to average.
function ringOf(games: TeamGame[], venue: "home" | "away"): { gm: number | null; gs: number | null; venue: number | null; btts: number | null } {
  const last = games.slice(0, RECENT);
  const avg = (list: TeamGame[], f: (g: TeamGame) => number): number | null =>
    list.length > 0 ? list.reduce((s, g) => s + f(g), 0) / list.length : null;
  const atVenue = last.filter((g) => !g.neutral && (venue === "home") === g.home);
  return {
    gm: avg(last, (g) => g.gf),
    gs: avg(last, (g) => g.ga),
    venue: venue === "home" ? avg(atVenue, (g) => g.gf) : avg(atVenue, (g) => g.ga),
    btts: last.length > 0 ? last.filter((g) => g.gf > 0 && g.ga > 0).length / last.length : null,
  };
}

// Slow half of the board: the per-league history walks behind the
// form/averages columns. Kept off the render path — see AoVivoBoard.
type LiveStatsBundle = {
  stats: Record<number, SofaBoardStats>;
  forms: Record<number, { home: ("V" | "E" | "D")[]; away: ("V" | "E" | "D")[] }>;
  rings: Record<number, SofaBoardRings>;
  labels: Record<number, string>;
};

async function computeLiveStats(supabase: SupabaseClient, userId: string, games: SofaLiveEntry[]): Promise<LiveStatsBundle> {
  const stats: Record<number, SofaBoardStats> = {};
  const forms: Record<number, { home: ("V" | "E" | "D")[]; away: ("V" | "E" | "D")[] }> = {};
  const rings: Record<number, SofaBoardRings> = {};
  const labels: Record<number, string> = {};
  const maps = await loadMaps(supabase, userId, "tournament");
  const teamMaps = await loadMaps(supabase, userId, "team");
  const toLocal = new Map(teamMaps.filter((m) => m.local_name).map((m) => [m.name, m.local_name]));
  const labelByCode = new Map<string, string>(LEAGUES.map((l) => [l.code, l.label as string]));
  const loaded = await Promise.all(
    maps.map(async (m) => {
      const seasons = await tournamentSeasons(supabase, userId, m.sofascore_id).catch(() => []);
      if (seasons.length === 0) return null;
      const teams = await seasonTeamNames(supabase, userId, m.sofascore_id, seasons[0].id, true).catch(() => [] as string[]);
      return teams.length > 0 ? { code: m.name_key, teams } : null;
    })
  );
  const leagues = (loaded.filter(Boolean) as { code: (typeof LEAGUES)[number]["code"]; teams: string[] }[]).map((l) => ({
    code: l.code,
    label: labelByCode.get(l.code) ?? l.code,
    teams: l.teams,
  }));
  const matchesByCode = new Map<string, PlayedMatch[]>();
  const matchesFor = async (code: (typeof LEAGUES)[number]["code"]): Promise<PlayedMatch[]> => {
    const hit = matchesByCode.get(code);
    if (hit) return hit;
    // fixtures:false: the board reads results only, and the loader's
    // fixture walk is the expensive half per league.
    const loaded = await loadSofaLeague(supabase, userId, code, { shots: false, fixtures: false }).catch(() => null);
    const matches = loaded?.data.matches ?? [];
    matchesByCode.set(code, matches);
    return matches;
  };
  // O torneio da própria fila decide (o live list traz o
  // uniqueTournament em cada linha): clubes repetem-se entre listas
  // mapeadas (São Paulo está na Série A e na Sudamericana) e escolher a
  // liga por nomes entre TODAS empata e cai na errada — Blooming–
  // Petrolero (División Profesional, Bolívia) e São Paulo–Vasco liam
  // "CONMEBOL Sudamericana" só porque os nomes batem certa na lista da
  //quela competição. Fora dos torneios mapeados, o quadro mostra só
  // estrelas e seguidos (mapear a competição no Mapa traz o jogo).
  const byTidCode = new Map<number, string>();
  const byTidLabel = new Map<number, string>();
  for (const m of maps) {
    const label = labelByCode.get(m.name_key);
    if (label) {
      byTidCode.set(m.sofascore_id, m.name_key);
      byTidLabel.set(m.sofascore_id, label);
    }
  }
  for (const g of games) {
    if (g.uniqueId === null) continue;
    const tidCode = byTidCode.get(g.uniqueId);
    if (!tidCode) continue;
    // Names that don't match the history cache yet (spelling): the row
    // stays score-only under the mapped header — inventing stats here
    // would be fabricating numbers.
    const scoped = leagues.filter((l) => l.code === tidCode);
    const found = scoped.length > 0 ? findGameByNames([g.home], [g.away], scoped) : null;
    const mappedLabel = byTidLabel.get(g.uniqueId) ?? labelByCode.get(tidCode) ?? tidCode;
    if (!found) {
      labels[g.id] = mappedLabel;
      continue;
    }
    // A mapped-league game keeps its row even when its clubs have no
    // history yet (score-only display, like a starred game).
    const local = (name: string): string => toLocal.get(name) ?? name;
    const matches = await matchesFor(tidCode as (typeof LEAGUES)[number]["code"]);
    if (matches.length === 0) {
      labels[g.id] = mappedLabel;
      continue;
    }
    const homeGames = gamesOf(matches, local(found.home));
    const awayGames = gamesOf(matches, local(found.away));
    if (homeGames.length === 0 && awayGames.length === 0) {
      labels[g.id] = mappedLabel;
      continue;
    }
    stats[g.id] = { home: summarize(homeGames.slice(0, RECENT)), away: summarize(awayGames.slice(0, RECENT)), leagueLabel: mappedLabel };
    forms[g.id] = { home: form(homeGames), away: form(awayGames) };
    rings[g.id] = { home: ringOf(homeGames, "home"), away: ringOf(awayGames, "away") };
  }
  return { stats, forms, rings, labels };
}

// One build per live-games set: while a build runs, later refreshes skip it.
const statsBuilding = new Set<string>();
function kickLiveStats(key: string, supabase: SupabaseClient, userId: string, games: SofaLiveEntry[]): void {
  if (statsBuilding.has(key)) return;
  statsBuilding.add(key);
  void computeLiveStats(supabase, userId, games)
    .then((bundle) => cacheSet(supabase, userId, key, bundle))
    .catch(() => {})
    .finally(() => statsBuilding.delete(key));
}

// Keyed by the live-games set: games start and end, the set changes, the key
// changes with it (djb2 of the sorted ids keeps the key column-sized).
function statsKeyFor(games: SofaLiveEntry[]): string {
  const ids = games.map((g) => g.id).sort((a, b) => a - b).join(",");
  let h = 5381;
  for (let i = 0; i < ids.length; i++) h = ((h << 5) + h + ids.charCodeAt(i)) | 0;
  return `aovivostats:v1:${(h >>> 0).toString(36)}`;
}

// Cached rows written by (or for) this page only — kept shape-tolerant so a
// past or partial bundle can never take down a render.
function applyLiveStats(
  payload: Record<string, unknown>,
  into: {
    stats: Record<number, SofaBoardStats>;
    forms: Record<number, { home: ("V" | "E" | "D")[]; away: ("V" | "E" | "D")[] }>;
    rings: Record<number, SofaBoardRings>;
    labels: Record<number, string>;
  }
): void {
  for (const field of ["stats", "forms", "rings", "labels"] as const) {
    const bundle = payload[field];
    if (typeof bundle !== "object" || bundle === null || Array.isArray(bundle)) continue;
    for (const [id, value] of Object.entries(bundle as Record<string, unknown>)) {
      const n = Number(id);
      if (!Number.isInteger(n)) continue;
      (into[field] as Record<number, unknown>)[n] = value;
    }
  }
}

export default async function AoVivoPage() {
  await requireAdmin();

  return (
    <div data-wide>
      <h1 className="hero-title mb-3"><Icon name="calc" className="mr-2 inline-block h-8 w-8 -translate-y-0.5 text-emerald-300" /> <span className="title-glow">Estatísticas</span><span className="hero-underline" /></h1>
      <PageInfo>
        Os jogos em direto agora nas tuas ligas mapeadas — e qualquer jogo estrelado ou que sigas pelo link do SofaScore
        (cola lá em baixo) — via SofaScore. Ligas fora do mapa não aparecem: o mundo tem 500+ em direto nas horas de
        ponta e nenhuma delas teria estatísticas aqui.
      </PageInfo>

      <EstatisticasTabs />

      <Following />

      <Suspense
        fallback={
          <p className="rounded-xl border border-dashed border-white/[0.07] px-4 py-10 text-center text-sm text-neutral-500">
            A procurar jogos em direto… (a primeira vez demora, depois é cache)
          </p>
        }
      >
        <AoVivoBoard />
      </Suspense>

      <div className="mt-4 max-w-4xl space-y-2 text-xs leading-relaxed text-neutral-500">
        <p>
          <span className="font-medium text-neutral-400">Como é feito:</span> a lista de jogos em direto vem do
          SofaScore, lida pelo scraper local (CloakBrowser) — é a mesma fonte que a calculadora live usa, jogo a jogo.
        </p>
        <p>
          <span className="font-medium text-neutral-400">Limites:</span> sem scraper ligado não há direto. Não há odds de casas de
          apostas nem estatísticas das ligas que não cobrimos.
        </p>
      </div>
    </div>
  );
}

// What you follow: the widgets of the games added by link, and the starred
// games waiting for kickoff.
async function Following() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const [{ data: watched }, { data: favs }] = await Promise.all([
    supabase
      .from("watched_matches")
      .select("id, home_team, away_team, sofascore_url")
      .order("created_at", { ascending: true }),
    supabase
      .from("favorite_games")
      .select("event_id, home, away, tournament")
      .eq("user_id", user.id)
      .is("promoted_at", null)
      .order("created_at", { ascending: true }),
  ]);
  const waiting = (favs ?? []) as { event_id: number; home: string; away: string; tournament: string | null }[];

  return (
    <>
      {(watched ?? []).length > 0 && <LiveWidgetsPanel watched={watched ?? []} />}
      {waiting.length > 0 && (
        <div className="dash-card">
          <h3 className="dash-title">A seguir · afixam sozinhos no Ao vivo ao apito</h3>
          <div className="grid gap-2 lg:grid-cols-2">
            {waiting.map((g) => (
              <div key={g.event_id} className="today-game">
                <Crest name={g.home} size={30} />
                <Crest name={g.away} size={30} />
                <p className="min-w-0 flex-1">
                  <b>
                    {g.home} – {g.away}
                  </b>
                  {g.tournament && <small>{g.tournament}</small>}
                </p>
                <UnfavButton eventId={g.event_id} label={`${g.home} vs ${g.away}`} />
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// Fast pass: the live list, the mapping and the per-league history (all
// cached) render the board; live 1X2 odds load client-side afterwards (see
// SofaLiveTable), and the interval score comes free in the list rows.
async function AoVivoBoard() {
  const now = new Date();
  // Live list from SofaScore via the local CloakBrowser scraper. Scraper
  // offline (or SofaScore refusing its calls) -> offline: true, and the page
  // says which one instead of blaming the scraper for a Cloudflare 403.
  const { games, offline, state: liveState, hint: liveHint } = await fetchSofaLiveNow(now.getTime());

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Starred games that are live pin themselves at the top, mapped or not:
  // they keep their row even though the board shows the mapped leagues only.
  const favorites = new Set(await feedPinned(games.map((g) => g.id)));

  // Games already in Em direto: the board shows ✓ and does not offer to add
  // them again (the same table the link form writes).
  const feedRows = user
    ? (await supabase.from("feed_games").select("event_id").eq("user_id", user.id)).data ?? []
    : [];
  const feedIds = feedRows.flatMap((r) => {
    const id = (r as { event_id?: unknown }).event_id;
    return typeof id === "number" ? [id] : [];
  });

  // Games followed by SofaScore link (the Vista widgets share this table):
  // they join the board as their own rows even when no mapped league covers
  // them. One event read per followed game per refresh — few, and capped.
  const watchedRows = user
    ? (await supabase
        .from("watched_matches")
        .select("id, home_team, away_team, sofascore_url")
        .eq("user_id", user.id)).data ?? []
    : [];
  const watched = watchedRows.flatMap((w) => {
    const eventId = w.sofascore_url ? parseSofascoreId(String(w.sofascore_url)) : null;
    return eventId !== null
      ? [{ rowId: w.id as string, eventId, label: `${w.home_team} vs ${w.away_team}` }]
      : [];
  });

  // Only built when there is something to look up: most of the time this page
  // has nothing mapped live and costs nothing beyond the SofaScore call above.
  // Which rows belong to mapped leagues is a cheap direct mapping (tournament
  // id only) — done inline so the board paints score rows instantly. The slow
  // half, the per-league history walks behind the form/averages columns, runs
  // in the background and caches per live-games set: a bot cycle or a handful
  // of game widgets no longer holds the board hostage (Oct 2026: renders of
  // 90s with bots/check in flight).
  const stats: Record<number, SofaBoardStats> = {};
  const forms: Record<number, { home: ("V" | "E" | "D")[]; away: ("V" | "E" | "D")[] }> = {};
  const rings: Record<number, SofaBoardRings> = {};
  const detail: Record<number, SofaBoardDetail> = {};
  const labels: Record<number, string> = {};
  const mappedIds = new Set<number>();
  let statsAviso: string | null = null;
  if (games.length > 0 && user) {
    const maps = await loadMaps(supabase, user.id, "tournament");
    const labelByCode = new Map<string, string>(LEAGUES.map((l) => [l.code, l.label as string]));
    for (const m of maps) {
      const label = labelByCode.get(m.name_key);
      if (!label) continue;
      for (const g of games) {
        if (g.uniqueId === m.sofascore_id) {
          mappedIds.add(g.id);
          if (!labels[g.id]) labels[g.id] = label;
        }
      }
    }
    const meta = await cacheGetAny(supabase, user.id, statsKeyFor(games)).catch(() => null);
    const age = meta ? now.getTime() - meta.fetchedAt : Number.POSITIVE_INFINITY;
    const payload = obj(meta?.payload ?? null);
    // Fresh under 10 min: plain cache hit. Older (up to the hour): serve it
    // anyway while the build reruns. With nothing cached yet the rows stay
    // score-only until the refresh after the first build lands.
    if (payload && (age <= 10 * 60_000 || age <= 60 * 60_000)) {
      applyLiveStats(payload, { stats, forms, rings, labels });
    }
    if (!payload || age > 10 * 60_000) {
      if (!payload) statsAviso = "As formas e anéis preparam-se em segundo plano — atualiza daqui a ~1 minuto.";
      kickLiveStats(statsKeyFor(games), supabase, user.id, games);
    }
  }
  // The board shows the mapped leagues only (plus starred games and followed
  // games): the world list tops 500 rows at peak time, and the extras carry no
  // useful stats. The interval score falls out of the list rows — the old
  // per-game `/event/{id}` read is gone.
  const kept = games.filter((g) => mappedIds.has(g.id) || favorites.has(g.id));
  // Followed games join as synthetic rows. The /event/{id} payload has the
  // same shape as a live-list row, so parseSofascoreLiveList builds the entry
  // (kickoff, phase, minute, HT...) — upcoming and finished games included:
  // following a game means seeing it from its kickoff, not only in play.
  const presentIds = new Set(kept.map((g) => g.id));
  if (!offline) {
    for (const w of watched.filter((w) => !presentIds.has(w.eventId)).slice(0, 12)) {
      try {
        const body = await sofaRaw<unknown>(`/event/${w.eventId}`);
        const e = obj(obj(body)?.event ?? body);
        if (!e) continue;
        const entry = parseSofascoreLiveList({ events: [e] }, now.getTime())[0];
        if (!entry || presentIds.has(entry.id)) continue;
        presentIds.add(entry.id);
        kept.push(entry);
      } catch {
        // Scraper miss: the chip stays, the row does not — next refresh tries.
      }
    }
    kept.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
  }
  for (const g of kept) {
    const h1 = g.homeHt;
    const a1 = g.awayHt;
    detail[g.id] = { ht: h1 !== null && a1 !== null ? [h1, a1] : null };
  }

  const n = (x: number): string => `${x} ${x === 1 ? "jogo em direto" : "jogos em direto"}`;
  return (
    <>
      <AoVivoFollow chips={watched.map((w) => ({ id: w.rowId, label: w.label }))} />
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-neutral-400">
          {liveState === "blocked" ? (
            "SofaScore a recusar as leituras"
          ) : offline ? (
            "Scraper SofaScore desligado"
          ) : kept.length < games.length ? (
            <>
              {n(kept.length)} no quadro (ligas mapeadas, estrelados e seguidos)
              <span className="text-neutral-600"> · {n(games.length)} em direto no mundo</span>
            </>
          ) : (
            n(kept.length)
          )}
        </p>
        <a href="/estatisticas/ao-vivo" className="btn-glow px-3 py-1.5 text-sm">
          Atualizar
        </a>
      </div>

      {statsAviso && <p className="mb-3 text-xs text-sky-300">{statsAviso}</p>}

      {liveState === "blocked" ? (
        <div className="rounded-xl border border-dashed border-amber-500/30 bg-amber-500/[0.04] px-4 py-10 text-center text-sm text-amber-200/90">
          <p className="mb-1 font-medium text-amber-200">O SofaScore está a recusar as leituras (Cloudflare).</p>
          <p className="text-neutral-400">
            O scraper está ligado, mas a sessão expirou: abre a janela do browser do scraper, resolve o desafio e
            atualiza esta página.
          </p>
          {liveHint && <p className="mt-2 text-xs text-neutral-500">{liveHint}</p>}
        </div>
      ) : offline ? (
        <p className="rounded-xl border border-dashed border-white/[0.07] px-4 py-10 text-center text-sm text-neutral-500">
          O scraper local do SofaScore está desligado. Liga-o com <code className="text-neutral-300">cd scraper {"&&"} npm start</code> e
          atualiza — sem ele não há de onde ler o direto.
        </p>
      ) : kept.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/[0.07] px-4 py-10 text-center text-sm text-neutral-500">
          {games.length === 0
            ? "Não encontrei nenhum jogo em direto agora. Ou não há mesmo nenhum a decorrer, ou a fonte não o mostrou desta vez — tenta atualizar daqui a pouco."
            : `Há ${n(games.length)} no mundo, mas nenhum nas tuas ligas mapeadas, estrelado ou seguido — cola o link ao lado de cima se quiseres acompanhar um deles.`}
          <br />
          <Link href="/estatisticas/jogos-dia" className="btn-soft mt-3 inline-block px-3 py-1.5">
            Ver os jogos de hoje
          </Link>
        </p>
      ) : (
        <SofaLiveTable games={kept} stats={stats} form={forms} rings={rings} detail={detail} autoPinned={[...favorites]} labels={labels} feedIds={feedIds} />
      )}
    </>
  );
}

// Starred games that are live right now: they pin themselves at the top of
// Ao vivo, marked auto. Reads favorite_games straight (never the Em direto
// feed). Needs no localStorage.
async function feedPinned(liveIds: number[]): Promise<number[]> {
  if (liveIds.length === 0) return [];
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data } = await supabase.from("favorite_games").select("event_id").eq("user_id", user.id);
  const live = new Set(liveIds);
  return (data ?? [])
    .map((r) => (r as { event_id?: unknown }).event_id)
    .filter((n): n is number => typeof n === "number" && live.has(n));
}
