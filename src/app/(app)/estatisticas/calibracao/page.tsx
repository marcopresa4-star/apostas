import WeekCover from "@/components/WeekCover";
import PageInfo from "@/components/PageInfo";
import { requireAdmin } from "@/lib/requireAdmin";
import { LEAGUES, isInternational } from "@/lib/footballData";
import { createClient } from "@/lib/supabase/server";
import { loadSofaLeague } from "@/lib/sofaLeague";
import { loadSofaInternational } from "@/lib/sofaIntl";
import { settleWon } from "@/lib/bets";
import EstatisticasTabs from "@/components/EstatisticasTabs";
import Icon from "@/components/Icon";

interface Row {
  league: string;
  home: string;
  away: string;
  match_date: string;
  pick_key: string;
  pick_group: string;
  label: string;
  p: number;
  base: number;
  fair: number;
  result: "won" | "lost" | "void" | null;
  settled_at: string | null;
  created_at: string;
}

const pct = (n: number): string => `${Math.round(n * 100)}%`;
// Below this a hit rate is just luck: the market stays off the podium.
const PODIUM_MIN = 5;
const odd = (n: number): string => (Number.isFinite(n) && n > 1 ? `@${n.toFixed(2).replace(".", ",")}` : "—");

// Settles what gained a result since it was logged: the first same-orientation
// fixture on or after the game's date. Keys that cannot settle alone
// (quarter lines stay manual, halves need an interval score the calendar
// never has) keep waiting instead of guessing — and are filtered out before
// reading any league, so a page full of them stays fast.
async function settlePending(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  pending: Row[]
): Promise<number> {
  // settleWon with a dummy score tells whether a key is decided by the final
  // score alone (non-null) or needs extra data/manual handling (null).
  const byLeague = new Map<string, Row[]>();
  for (const r of pending) {
    if (settleWon(r.pick_key, [0, 0]) === null) continue;
    const list = byLeague.get(r.league) ?? [];
    list.push(r);
    byLeague.set(r.league, list);
  }
  const settleLeague = async (code: string, rows: Row[]): Promise<number> => {
    let pool: { date: string; team1: string; team2: string; ft: [number, number] }[] = [];
    try {
      if (isInternational(code)) {
        const s = await loadSofaInternational(supabase, userId, new Date()).catch(() => null);
        if (s) pool = s.games.map((g) => ({ date: g.date, team1: g.home, team2: g.away, ft: [g.hg, g.ag] as [number, number] }));
      } else {
        const l = await loadSofaLeague(supabase, userId, code, { history: false, shots: false }).catch(() => null);
        if (l) pool = l.data.fixtures.filter((f) => f.ft).map((f) => ({ date: f.date, team1: f.team1, team2: f.team2, ft: f.ft! }));
      }
    } catch {
      return 0;
    }
    pool.sort((a, b) => a.date.localeCompare(b.date));
    let leagueSettled = 0;
    for (const row of rows) {
      const game = pool.find((g) => g.team1 === row.home && g.team2 === row.away && g.date >= row.match_date);
      if (!game) continue;
      const result = settleWon(row.pick_key, game.ft);
      if (!result) continue;
      const { error } = await supabase
        .from("calibration_picks")
        .update({ result, settled_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("league", row.league)
        .eq("home", row.home)
        .eq("away", row.away)
        .eq("match_date", row.match_date)
        .eq("pick_key", row.pick_key);
      if (!error) leagueSettled++;
    }
    return leagueSettled;
  };
  const counts = await Promise.all([...byLeague.entries()].map(([code, rows]) => settleLeague(code, rows)));
  return counts.reduce((n, c) => n + c, 0);
}

export default async function CalibracaoPage() {
  await requireAdmin();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return <p className="text-sm text-neutral-400">Sem sessão.</p>;

  const { data, error } = await supabase
    .from("calibration_picks")
    .select("league, home, away, match_date, pick_key, pick_group, label, p, base, fair, result, settled_at, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .returns<Row[]>();

  if (error) {
    return (
      <div>
        <h1 className="hero-title mb-3"><Icon name="calc" className="mr-2 inline-block h-8 w-8 -translate-y-0.5 text-emerald-300" /> <span className="title-glow">Estatísticas</span><span className="hero-underline" /></h1>
        <EstatisticasTabs />
        <p className="max-w-4xl rounded-lg bg-red-950 px-4 py-3 text-sm text-red-300">
          Não consegui ler as sugestões registadas ({error.message}). Se a tabela ainda não existe, corre a migração 0038 no Supabase.
        </p>
      </div>
    );
  }

  let rows = data ?? [];
  const pendingBefore = rows.filter((r) => !r.result);
  if (pendingBefore.some((r) => settleWon(r.pick_key, [0, 0]) !== null)) {
    const changed = await settlePending(supabase, user.id, pendingBefore);
    if (changed > 0) {
      const refreshed = await supabase
        .from("calibration_picks")
        .select("league, home, away, match_date, pick_key, pick_group, label, p, base, fair, result, settled_at, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .returns<Row[]>();
      if (!refreshed.error && refreshed.data) rows = refreshed.data;
    }
  }
  const pending = rows.filter((r) => !r.result);
  const settled = rows.filter((r) => r.result);
  const decided = settled.filter((r) => r.result === "won" || r.result === "lost");

  const labelOf = (code: string): string => LEAGUES.find((l) => l.code === code)?.label ?? code;
  const agg = (list: Row[]): { n: number; hits: number; avgP: number } => ({
    n: list.length,
    hits: list.filter((r) => r.result === "won").length,
    avgP: list.length > 0 ? list.reduce((s, r) => s + r.p, 0) / list.length : 0,
  });
  const groups = ["result", "goals", "btts", "halves"] as const;
  const groupName: Record<string, string> = { result: "Resultado", goals: "Golos", btts: "Ambas marcam", halves: "Partes" };
  const overall = agg(decided);
  const byLeague = new Map<string, Row[]>();
  for (const r of decided) {
    const list = byLeague.get(r.league) ?? [];
    list.push(r);
    byLeague.set(r.league, list);
  }
  const leagueRows = [...byLeague.entries()]
    .map(([code, list]) => ({ code, ...agg(list) }))
    .sort((a, b) => b.n - a.n);
  // Markets by hit rate. The label carries team names: swap them for the side.
  const byMarket = new Map<string, { label: string; list: Row[] }>();
  for (const r of decided) {
    const m = byMarket.get(r.pick_key) ?? { label: r.label.replace(r.home, "casa").replace(r.away, "fora"), list: [] };
    m.list.push(r);
    byMarket.set(r.pick_key, m);
  }
  const ranked = [...byMarket.values()]
    .map((m) => ({ label: m.label, ...agg(m.list) }))
    .filter((m) => m.n >= PODIUM_MIN)
    .sort((a, b) => b.hits / b.n - a.hits / a.n || b.n - a.n);
  const weekAgo = new Date(new Date().getTime() - 7 * 86_400_000);
  const since = weekAgo.toISOString().slice(0, 10);
  const week = decided.filter((r) => r.match_date >= since);
  const say = (r: Row | undefined) => (r ? `${r.label} · ${r.home} – ${r.away}` : null);
  // Best: the least likely one that landed. Worst: the surest one that did not.
  const best = say(week.filter((r) => r.result === "won").sort((a, b) => a.p - b.p)[0]);
  const worst = say(week.filter((r) => r.result === "lost").sort((a, b) => b.p - a.p)[0]);
  const [{ data: weekAlerts }, { data: botNames }] = await Promise.all([
    supabase.from("bot_alerts").select("bot_id, hit").eq("user_id", user.id).gte("created_at", weekAgo.toISOString()),
    supabase.from("bots").select("id, name").eq("user_id", user.id),
  ]);
  const tallies = new Map<string, { hits: number; total: number }>();
  for (const a of (weekAlerts ?? []) as { bot_id: string; hit: boolean | null }[]) {
    if (a.hit === null) continue;
    const t = tallies.get(a.bot_id) ?? { hits: 0, total: 0 };
    t.total += 1;
    if (a.hit) t.hits += 1;
    tallies.set(a.bot_id, t);
  }
  const top = [...tallies].sort((a, b) => b[1].hits - a[1].hits || a[1].total - b[1].total)[0];
  const topName = (botNames ?? []).find((b) => (b as { id: string }).id === top?.[0]) as { name: string } | undefined;
  const bot = top && topName && top[1].hits > 0 ? { name: topName.name, ...top[1] } : null;
  const recent = settled
    .filter((r) => r.settled_at)
    .sort((a, b) => (b.settled_at ?? "").localeCompare(a.settled_at ?? ""))
    .slice(0, 20);

  return (
    <div data-wide>
      <h1 className="hero-title mb-3"><Icon name="calc" className="mr-2 inline-block h-8 w-8 -translate-y-0.5 text-emerald-300" /> <span className="title-glow">Estatísticas</span><span className="hero-underline" /></h1>
      <PageInfo>
        Acerto real das sugestões do Comparar: o que o modelo disse contra o que aconteceu, por família de mercado.
      </PageInfo>

      <EstatisticasTabs />

      <WeekCover
        won={week.filter((r) => r.result === "won").length}
        lost={week.filter((r) => r.result === "lost").length}
        best={best}
        worst={worst}
        bot={bot}
      />

      <div className="mb-4 max-w-4xl glass p-5">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <p className="text-2xl font-bold text-neutral-100">{decided.length}</p>
            <p className="text-[11px] uppercase tracking-wide text-neutral-500">decididas</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-emerald-400">{overall.n > 0 ? pct(overall.hits / overall.n) : "–"}</p>
            <p className="text-[11px] uppercase tracking-wide text-neutral-500">acertaram</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-neutral-300">{overall.n > 0 ? pct(overall.avgP) : "–"}</p>
            <p className="text-[11px] uppercase tracking-wide text-neutral-500">chance média dita</p>
          </div>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">
          Cada jogo do Comparar regista a primeira sugestão uma vez; quando o resultado chega, liquida sozinha
          (devoluções excluídas, linhas de quartos e mercados de partes ficam por decidir — liquidam-se à mão na Jornada). Com menos de 30
          casos por família, isto é ruído, não veredicto. {pending.length > 0 && `${pending.length} ainda por decidir.`}
        </p>
      </div>

      {ranked.length > 0 && (
        <div className="mb-4 max-w-4xl glass p-4">
          <h3 className="mb-3 text-sm font-semibold text-neutral-300">Onde mais acertas</h3>
          <ol className="podium">
            {ranked.slice(0, 3).map((m, i) => (
              <li key={m.label} data-place={i + 1}>
                <b>{pct(m.hits / m.n)}</b>
                <span>{m.label}</span>
                <small>
                  {m.hits} em {m.n}
                  {m.n < 30 && " · poucos casos"}
                </small>
                <i>{i + 1}.º</i>
              </li>
            ))}
          </ol>
          {ranked.slice(3).map((m) => (
            <div key={m.label} className="cal-bar">
              <span>{m.label}</span>
              <i>
                <u style={{ width: `${(m.hits / m.n) * 100}%` }} />
              </i>
              <b>{pct(m.hits / m.n)}</b>
              <small>em {m.n}</small>
            </div>
          ))}
          <p className="mt-2 text-[11px] text-neutral-500">Entram os mercados com pelo menos {PODIUM_MIN} sugestões decididas.</p>
        </div>
      )}

      <div className="mb-4 max-w-4xl glass p-4">
        <h3 className="mb-2 text-sm font-semibold text-neutral-300">Por família</h3>
        {groups.map((g) => {
          const a = agg(decided.filter((r) => r.pick_group === g));
          return (
            <div key={g} className="cal-bar">
              <span>{groupName[g]}</span>
              <i>
                <u style={{ width: `${a.n > 0 ? (a.hits / a.n) * 100 : 0}%` }} />
                {a.n > 0 && <s style={{ left: `${a.avgP * 100}%` }} title={`Chance média dita: ${pct(a.avgP)}`} />}
              </i>
              <b>{a.n > 0 ? pct(a.hits / a.n) : "–"}</b>
              <small>{a.n > 0 ? `em ${a.n} · dita ${pct(a.avgP)}` : "sem casos"}</small>
            </div>
          );
        })}
        <p className="mt-2 text-[11px] text-neutral-500">O traço marca a chance que o modelo disse.</p>
      </div>

      {leagueRows.length > 0 && (
        <div className="mb-4 max-w-4xl glass p-4">
          <h3 className="mb-2 text-sm font-semibold text-neutral-300">Por liga</h3>
          <div className="space-y-1 text-xs tabular-nums">
            {leagueRows.map((l) => (
              <div key={l.code} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-neutral-300">{labelOf(l.code)}</span>
                <span className="shrink-0 text-neutral-200">
                  <span className="font-bold text-emerald-400">{pct(l.hits / l.n)}</span> em {l.n} · dita {pct(l.avgP)}
                  {l.n < 30 && <span className="text-neutral-500"> · poucos casos</span>}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
            Onde o acerto fica abaixo do dito, confia menos; onde acompanha, confia mais.
          </p>
        </div>
      )}

      {recent.length > 0 && (
        <div className="max-w-4xl glass p-4">
          <h3 className="mb-2 text-sm font-semibold text-neutral-300">Últimas decididas</h3>
          <div className="space-y-1 text-xs tabular-nums">
            {recent.map((r) => (
              <div key={`${r.league}|${r.home}|${r.away}|${r.match_date}|${r.pick_key}`} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-neutral-300">
                  <span className={r.result === "won" ? "font-bold text-emerald-400" : r.result === "lost" ? "font-bold text-red-400" : "font-bold text-neutral-500"}>
                    {r.result === "won" ? "✓" : r.result === "lost" ? "✗" : "↩"}
                  </span>{" "}
                  {r.label} · {r.home} vs {r.away}{" "}
                  <span className="text-neutral-500">({labelOf(r.league)} · {pct(r.p)} · {odd(r.fair)})</span>
                </span>
                <span className="shrink-0 text-neutral-500">{r.match_date.slice(8, 10)}/{r.match_date.slice(5, 7)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
