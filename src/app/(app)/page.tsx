import { requireAdmin } from "@/lib/requireAdmin";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Crest } from "@/components/ui";
import HomeHero from "@/components/HomeHero";
import TodayBoard from "@/components/TodayBoard";
import DayMatrix from "@/components/DayMatrix";
import { Suspense } from "react";

// The day's games at a glance. Anything live has its own pages.
export default async function DashboardPage() {
  await requireAdmin();
  const supabase = await createClient();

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
  const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const now = new Date();
  const day = dayOf(now);
  const before = new Date(now);
  before.setDate(before.getDate() - 1);
  const { data: beforeRows } = user
    ? await supabase
        .from("calibration_picks")
        .select("home, away, label, result")
        .eq("user_id", user.id)
        .eq("match_date", dayOf(before))
        .limit(60)
    : { data: null };
  const settled = ((beforeRows ?? []) as { home: string; away: string; label: string; result: string | null }[]).filter(
    (r) => r.result === "won" || r.result === "lost"
  );
  const settledWon = settled.filter((r) => r.result === "won").length;
  // Success rate of the last eight weeks that have decided picks.
  const { data: history } = user
    ? await supabase
        .from("calibration_picks")
        .select("match_date, result")
        .eq("user_id", user.id)
        .in("result", ["won", "lost"])
        .order("match_date", { ascending: false })
        .limit(1000)
    : { data: null };
  const weeks = new Map<string, { won: number; all: number }>();
  for (const r of (history ?? []) as { match_date: string | null; result: string }[]) {
    if (!r.match_date) continue;
    const monday = new Date(`${r.match_date.slice(0, 10)}T12:00:00`);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const week = dayOf(monday);
    const w = weeks.get(week) ?? { won: 0, all: 0 };
    w.all += 1;
    if (r.result === "won") w.won += 1;
    weeks.set(week, w);
  }
  const spark = [...weeks]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([week, w]) => ({ week: `${week.slice(8)}/${week.slice(5, 7)}`, rate: Math.round((w.won / w.all) * 100) }));
  const followed = (favs ?? []).map((f) => `${(f as { home?: string }).home}|${(f as { away?: string }).away}`);

  const alerts = (alertRows ?? []) as { id: string; home: string; away: string; minute: number; hg: number; ag: number; text: string; hit: boolean | null }[];
  const decided = (won ?? 0) + (lost ?? 0);
  const rate = decided > 0 ? Math.round(((won ?? 0) / decided) * 100) : 0;

  return (
    <div data-wide className="today">
      <HomeHero
        stats={[{ label: "Sugestões certas", value: rate, suffix: "%", hint: `${won ?? 0} certas · ${lost ?? 0} falhadas`, spark }]}
      />

      <div className="board">
        {/* The day's numbers can take a while the first time: the page does not wait. */}
        <Suspense
          fallback={
            <div role="status" className="t-feature dash-card">
              <p className="mb-3 text-sm text-neutral-500">A calcular os jogos de hoje… (a primeira vez do dia demora)</p>
              <div className="skeleton h-32" />
            </div>
          }
        >
          <DayMatrix
            day={day}
            pais=""
            ligaSel=""
            equipa=""
            diretos={false}
            refresh={false}
            render={(table) => <TodayBoard table={table} day={day} followed={followed} />}
          />
        </Suspense>

        <aside className="t-side min-w-0 space-y-3">
          <section className="dash-card">
            <h3 className="dash-title">{settled.length > 0 ? `Ontem acertaste ${settledWon} de ${settled.length}` : "Ontem"}</h3>
            {settled.length > 0 && (
              <div className="hj-score" aria-hidden>
                {settled.map((r, i) => (
                  <i key={i} data-result={r.result} />
                ))}
              </div>
            )}
            {settled.length === 0 && <p className="text-xs text-neutral-500">Sem sugestões de ontem já decididas.</p>}
            {settled.slice(0, 3).map((r, i) => (
              <div key={i} className="today-game">
                <p className="min-w-0 flex-1">
                  <b>{r.label}</b>
                  <small>
                    {r.home} – {r.away}
                  </small>
                </p>
                <span className="today-chip" data-result={r.result}>
                  {r.result === "won" ? "Certa" : "Falhou"}
                </span>
              </div>
            ))}
          </section>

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
