import { requireAdmin } from "@/lib/requireAdmin";
import { createClient } from "@/lib/supabase/server";
import LiveWidgetsPanel from "@/components/LiveWidgetsPanel";
import UnfavButton from "@/components/UnfavButton";
import Link from "next/link";
import { Crest } from "@/components/ui";
import HomeHero from "@/components/HomeHero";
import TodayGames from "@/components/TodayGames";
import { cacheGetAny } from "@/lib/sofaCache";

// The day at a glance: the live board (games you added to follow) beside what
// you analysed last and what the bots flagged.
export default async function DashboardPage() {
  await requireAdmin();
  const supabase = await createClient();

  const { data: watchedMatches } = await supabase
    .from("watched_matches")
    .select("id, home_team, away_team, sofascore_url")
    .order("created_at", { ascending: true });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: favs } = user
    ? await supabase
        .from("favorite_games")
        .select("event_id, home, away, tournament")
        .eq("user_id", user.id)
        .is("promoted_at", null)
        .order("created_at", { ascending: true })
    : { data: null };

  const [{ data: pickRows }, { data: alertRows }, { count: won }, { count: lost }] = user
    ? await Promise.all([
        supabase
          .from("calibration_picks")
          .select("league, home, away, match_date, label, p, result")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("bot_alerts")
          .select("id, home, away, minute, hg, ag, text, hit")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(3),
        supabase.from("calibration_picks").select("*", { count: "exact", head: true }).eq("user_id", user.id).eq("result", "won"),
        supabase.from("calibration_picks").select("*", { count: "exact", head: true }).eq("user_id", user.id).eq("result", "lost"),
      ])
    : [{ data: null }, { data: null }, { count: 0 }, { count: 0 }];

  // One row per game: the report logs several picks for the same one.
  const analyses = new Map<string, { league: string; home: string; away: string; match_date: string; label: string; p: number; result: string | null }>();
  for (const r of (pickRows ?? []) as { league: string; home: string; away: string; match_date: string; label: string; p: number; result: string | null }[]) {
    const id = `${r.league}|${r.home}|${r.away}|${r.match_date}`;
    if (!analyses.has(id) && analyses.size < 3) analyses.set(id, r);
  }
  // Today's games come from the table "Jogos por dia" already computed: the
  // home page never makes the scraper work.
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const matrix = user ? await cacheGetAny(supabase, user.id, `daymatrix:v4:${day}||`).catch(() => null) : null;

  const alerts = (alertRows ?? []) as { id: string; home: string; away: string; minute: number; hg: number; ag: number; text: string; hit: boolean | null }[];
  const decided = (won ?? 0) + (lost ?? 0);
  const rate = decided > 0 ? Math.round(((won ?? 0) / decided) * 100) : 0;

  return (
    <div data-wide className="today">
      <HomeHero
        stats={[
          { label: "A seguir", value: (favs ?? []).length },
          { label: "A acompanhar", value: (watchedMatches ?? []).length },
          { label: "Sugestões certas", value: rate, suffix: "%", hint: `${won ?? 0} certas · ${lost ?? 0} falhadas` },
        ]}
      />

      <TodayGames table={matrix?.payload} day={day} />

      <div className="today-grid">
        <div className="min-w-0">
          <LiveWidgetsPanel watched={watchedMatches ?? []} />

          {(favs ?? []).length > 0 && (
            <div className="dash-card">
              <h3 className="dash-title">A seguir · afixam sozinhos no Ao vivo ao apito</h3>
              <div className="grid gap-2 lg:grid-cols-2">
                {(favs ?? []).map((f) => {
                  const g = f as { event_id?: unknown; home?: unknown; away?: unknown; tournament?: unknown };
                  if (typeof g.event_id !== "number") return null;
                  const home = typeof g.home === "string" ? g.home : "";
                  const away = typeof g.away === "string" ? g.away : "";
                  return (
                    <div key={g.event_id} className="today-game">
                      <Crest name={home} size={30} />
                      <Crest name={away} size={30} />
                      <p className="min-w-0 flex-1">
                        <b>
                          {home} – {away}
                        </b>
                        {typeof g.tournament === "string" && <small>{g.tournament}</small>}
                      </p>
                      <UnfavButton eventId={g.event_id} label={`${home} vs ${away}`} />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <aside className="min-w-0 space-y-3">
          <div className="dash-card">
            <h3 className="dash-title flex items-center justify-between gap-2">
              Últimas análises
              <Link href="/estatisticas/calibracao" className="text-xs font-semibold text-emerald-400">
                Ver calibração
              </Link>
            </h3>
            {analyses.size === 0 && <p className="text-xs text-neutral-500">Abre um jogo em Comparar equipas e ele aparece aqui.</p>}
            {[...analyses.entries()].map(([id, g]) => (
              <Link
                key={id}
                href={`/estatisticas?${new URLSearchParams({ liga: g.league, casa: g.home, fora: g.away, data_jogo: g.match_date })}`}
                className="today-game"
              >
                <Crest name={g.home} size={30} />
                <Crest name={g.away} size={30} />
                <p className="min-w-0 flex-1">
                  <b>
                    {g.home} – {g.away}
                  </b>
                  <small>{g.label}</small>
                </p>
                <span className="today-chip" data-result={g.result ?? "open"}>
                  {g.result === "won" ? "Certa" : g.result === "lost" ? "Falhou" : `${Math.round(g.p * 100)}%`}
                </span>
              </Link>
            ))}
          </div>

          <div className="dash-card">
            <h3 className="dash-title">Alertas dos bots</h3>
            {alerts.length === 0 && (
              <p className="text-xs text-neutral-500">
                Ainda sem alertas.{" "}
                <Link href="/bots" className="font-semibold text-emerald-400">
                  Gerir bots
                </Link>
              </p>
            )}
            {alerts.map((a) => (
              <Link key={a.id} href="/bots" className="today-game">
                <span className="today-minute">{a.minute}&apos;</span>
                <p className="min-w-0 flex-1">
                  <b>
                    {a.home} {a.hg}–{a.ag} {a.away}
                  </b>
                  <small>{a.text}</small>
                </p>
                {a.hit !== null && (
                  <span className="today-chip" data-result={a.hit ? "won" : "lost"}>
                    {a.hit ? "Certo" : "Falhou"}
                  </span>
                )}
              </Link>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
