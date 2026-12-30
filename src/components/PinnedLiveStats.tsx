"use client";

import Icon from "@/components/Icon";
import { useEffect, useMemo, useState } from "react";
import type { MomentumPoint } from "./SofaScoreWidget";
import { parseStatRows } from "./LiveEvolutionChart";
import type { GameIncident } from "@/app/api/sofascore/incidents/route";
import { l15Reading, modelNext15, pressureSummary, type PressureShot, type PressureSummary } from "@/lib/livePressure";

// Expandable live-stats panel for a pinned game (Ao vivo board): momentum
// bars with goal/card markers and series toggles, key-stat chips, the
// incident list ("lances") and grouped stat bars. Only rows with readings
// render — the rest is silence, not zeros.
interface StatVals {
  home: number | null;
  away: number | null;
}

const GROUPS: { title: string; rows: { key: string; label: string; pct?: boolean }[] }[] = [
  { title: "Domínio", rows: [{ key: "Posse de bola", label: "Posse de bola", pct: true }] },
  {
    title: "Remates",
    rows: [
      { key: "Remates", label: "Remates" },
      { key: "Remates à baliza", label: "À baliza" },
      { key: "Grandes chances", label: "Grandes chances" },
    ],
  },
  {
    title: "Bolas paradas",
    rows: [
      { key: "Cantos", label: "Cantos" },
      { key: "Cruzamentos", label: "Cruzamentos" },
      { key: "Foras de jogo", label: "Foras de jogo" },
    ],
  },
  {
    title: "Disciplina",
    rows: [
      { key: "Faltas", label: "Faltas" },
      { key: "__yellows", label: "Amarelos" },
    ],
  },
];

const fmt = (v: number | null, pct?: boolean): string => {
  if (v === null || !Number.isFinite(v)) return "—";
  if (pct) return `${Math.round(v)}%`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(".", ",");
};

// Face to face: each side grows from the middle, the leader in full colour.
function BarRow({ home, away, label, pct }: { home: number | null; away: number | null; label: string; pct?: boolean }) {
  const h = home ?? 0;
  const a = away ?? 0;
  const top = pct ? 100 : Math.max(h, a, 1);
  return (
    <div className="lv-row">
      <b className={h > a ? "lead home" : ""}>{fmt(home, pct)}</b>
      <span>{label}</span>
      <b className={a > h ? "lead away" : ""}>{fmt(away, pct)}</b>
      <i className="home">
        <u style={{ width: `${(h / top) * 100}%` }} />
      </i>
      <i className="away">
        <u style={{ width: `${(a / top) * 100}%` }} />
      </i>
    </div>
  );
}

// Attack momentum as two areas (home up, away down) with goal/card markers and
// per-layer toggles in the legend.
function MomentumBars({
  points,
  incidents,
  shots,
  home,
  away,
}: {
  points: MomentumPoint[];
  incidents: GameIncident[];
  shots: PressureShot[];
  home: string;
  away: string;
}) {
  const [showHome, setShowHome] = useState(true);
  const [showAway, setShowAway] = useState(true);
  const [showGoals, setShowGoals] = useState(true);
  const [showCards, setShowCards] = useState(true);
  const [showShots, setShowShots] = useState(true);
  const W = 420;
  const H = 180;
  const PADX = 10;
  const mid = H / 2;
  const maxMinute = Math.max(90, ...points.map((p) => p.minute));
  const maxAbs = Math.max(10, ...points.map((p) => Math.abs(p.value)));
  const x = (m: number): number => PADX + (Math.min(m, maxMinute) / maxMinute) * (W - PADX * 2);
  const y = (v: number): number => mid - (v / maxAbs) * (mid - 16);
  const goals = showGoals ? incidents.filter((i) => i.kind === "goal") : [];
  const cards = showCards ? incidents.filter((i) => i.kind === "yellow" || i.kind === "red") : [];
  // Shots without a goal marker: each is a dot on its side's strip, the dot
  // grows with the chance's xG (plain small dot where the shotmap has none).
  const shotDots = showShots ? shots.filter((s) => !s.goal) : [];
  const toggle = (on: boolean) => `lv-chip${on ? "" : " off"}`;
  if (points.length === 0) return null;
  const sorted = [...points].sort((a, b) => a.minute - b.minute);
  const area = (side: 1 | -1) =>
    `M${x(sorted[0].minute)},${mid} ` +
    sorted.map((p) => `L${x(p.minute)},${y(side * p.value > 0 ? p.value : 0)}`).join(" ") +
    ` L${x(sorted[sorted.length - 1].minute)},${mid} Z`;
  return (
    <section className="lv-box">
      <h4>Momentum</h4>
      <div className="lv-chips">
        <button type="button" onClick={() => setShowHome((v) => !v)} className={toggle(showHome)} title="Série da casa">
          <i className="dot home" />
          {home}
        </button>
        <button type="button" onClick={() => setShowAway((v) => !v)} className={toggle(showAway)} title="Série de fora">
          <i className="dot away" />
          {away}
        </button>
        <button type="button" onClick={() => setShowGoals((v) => !v)} className={toggle(showGoals)} title="Marcadores de golo">
          <Icon name="ball" className="h-3.5 w-3.5" />Golos
        </button>
        <button type="button" onClick={() => setShowCards((v) => !v)} className={toggle(showCards)} title="Marcadores de cartão">
          <span className="card-mark card-mark-yellow" aria-hidden />Cartões
        </button>
        {shots.some((s) => !s.goal) && (
          <button type="button" onClick={() => setShowShots((v) => !v)} className={toggle(showShots)} title="Remates no minuto em que aconteceram">
            • Remates
          </button>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="lv-chart" role="img" aria-label={`Momentum de ${home} contra ${away}`}>
        {[15, 30, 45, 60, 75, 90]
          .filter((t) => t <= maxMinute)
          .map((t) => (
            <g key={t}>
              <line className={t === 45 ? "half" : "grid"} x1={x(t)} x2={x(t)} y1="4" y2={H - 14} />
              <text x={x(t)} y={H - 3} textAnchor="middle">
                {t === 45 ? "INT" : `${t}'`}
              </text>
            </g>
          ))}
        {showHome ? <path className="area home" d={area(1)} /> : null}
        {showAway ? <path className="area away" d={area(-1)} /> : null}
        <line className="zero" x1={PADX} x2={W - PADX} y1={mid} y2={mid} />
        {shotDots.map((s, i) => (
          <circle key={`s${i}`} className={`shot ${s.home ? "home" : "away"}`} cx={x(s.minute)} cy={s.home ? 8 : H - 20} r={s.xg === null ? 2 : Math.min(4.5, 2.2 + s.xg * 5)}>
            <title>{`${s.minute}' — remate de ${s.home ? home : away}${s.xg !== null ? ` · xG ${s.xg.toFixed(2).replace(".", ",")}` : ""}`}</title>
          </circle>
        ))}
        {goals.map((g, i) => (
          <g key={`g${i}`}>
            <title>{`${g.minute}' — ${g.text}`}</title>
            <line className={`goal-pin ${g.home ? "home" : "away"}`} x1={x(g.minute)} x2={x(g.minute)} y1={mid} y2={g.home ? 18 : H - 30} />
            <circle className={`goal-head ${g.home ? "home" : "away"}`} cx={x(g.minute)} cy={g.home ? 18 : H - 30} r="6" />
          </g>
        ))}
        {cards.map((c, i) => (
          <g key={`c${i}`}>
            <title>{`${c.minute}' — ${c.text}`}</title>
            <rect x={x(c.minute) - 3} y={c.home ? 30 : H - 48} width="6" height="9" rx="1.5" fill={c.kind === "red" ? "#ef4444" : "#facc15"} />
          </g>
        ))}
      </svg>
    </section>
  );
}

// xG / L15 / L15' above the chart: the numbers the CornerPro mock shows, from
// the game's own shotmap (our definitions, see livePressure.ts). One row per
// metric; a metric with no data on either side is not rendered (silence, not
// zeros). xG is SofaScore's, not CornerPro's proprietary split.
function PressureValues({ p, home, away, finished }: { p: PressureSummary; home: string; away: string; finished: boolean }) {
  const fmt = (v: number | null): string => (v === null ? "—" : v.toFixed(2).replace(".", ","));
  const rows = [
    { label: "xG", title: "Golos esperados acumulados (shotmap do SofaScore)", home: p.home.xg, away: p.away.xg },
    { label: "L15", title: "Últimos 15': xG criado (remates quando a competição não tem xG)", home: p.home.l15, away: p.away.l15 },
    {
      label: "L15'",
      title: p.hasXg
        ? p.l15pSource === "model"
          ? "Próximos 15': xG esperado pelo modelo live (pré-jogo, resultado, vermelhos e xG)"
          : "Próximos 15': xG esperado pelo ritmo recente"
        : "Próximos 15': remates esperados pelo ritmo recente (sem xG nesta competição)",
      home: p.home.l15p,
      away: p.away.l15p,
      // Says where the number comes from, so the reader knows whether it is
      // the model or the fallback without opening the tooltip.
      source: p.l15pSource,
    },
  ].filter((r) => r.home !== null || r.away !== null);
  if (rows.length === 0) return null;
  // The open/one-way reading is calibrated in xG-per-15'; without xG the
  // fallback counts shots, so the same thresholds would always read "open".
  const reading = finished || !p.hasXg ? null : l15Reading(p.home.l15p, p.away.l15p, home, away);
  return (
    <section className="lv-box">
      <h4>{p.hasXg ? "Perigo (xG)" : "Perigo (remates)"}</h4>
      <div className="lv-tiles">
        {rows.map((r) => (
          <div key={r.label} title={r.title}>
            <span>
              {r.label === "xG" ? "Total" : r.label === "L15" ? "Últimos 15'" : "Próximos 15'"}
              {"source" in r && r.source ? <em>{r.source === "model" ? "modelo" : "ritmo"}</em> : null}
            </span>
            <p>
              <b className="home">{fmt(r.home)}</b>
              <b className="away">{fmt(r.away)}</b>
            </p>
          </div>
        ))}
      </div>
      <p className="lv-note">
        {p.hasXg
          ? `L15 = xG dos últimos 15' · remates ${p.home.shots15}–${p.away.shots15}.`
          : `Sem xG nesta competição: L15 conta os remates dos últimos 15' (${p.home.shots15}–${p.away.shots15}).`}{" "}
        {finished
          ? "Jogo terminado: L15' não se aplica."
          : !p.hasXg
            ? "L15' = ritmo recente de remates (sem xG nesta competição)."
            : p.l15pSource === "model"
              ? "L15' = modelo live (pré-jogo, resultado, vermelhos, xG)"
              : "L15' = ritmo recente de xG"}
        {reading ? ` — ${reading}.` : finished ? "" : "."}
      </p>
    </section>
  );
}

function Lances({ incidents }: { incidents: GameIncident[] }) {
  const rows = incidents.filter((i) => i.kind === "goal" || i.kind === "yellow" || i.kind === "red").slice().reverse();
  if (rows.length === 0) return null;
  return (
    <section className="lv-box">
      <h4>Lances do jogo</h4>
      <ol className="lv-timeline">
        {rows.map((r, i) => (
          <li key={`${r.minute}-${i}`} className={`${r.home ? "home" : "away"} ${r.kind}`}>
            <span>
              {r.kind === "goal" ? <Icon name="ball" className="h-3.5 w-3.5" /> : <i className={`card-mark card-mark-${r.kind === "red" ? "red" : "yellow"}`} />}
              {r.text}
            </span>
            <time>{r.minute}&apos;</time>
          </li>
        ))}
      </ol>
    </section>
  );
}

async function readJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  }
}

export default function PinnedLiveStats({
  eventId,
  homeName,
  awayName,
}: {
  eventId: number;
  homeName: string;
  awayName: string;
}) {
  const [stats, setStats] = useState<Record<string, StatVals>>({});
  const [momentum, setMomentum] = useState<MomentumPoint[]>([]);
  const [incidents, setIncidents] = useState<GameIncident[]>([]);
  const [yellows, setYellows] = useState<StatVals>({ home: null, away: null });
  // Shotmap: xG per shot, the source of xG / L15 above the chart.
  const [shots, setShots] = useState<PressureShot[]>([]);
  const [minute, setMinute] = useState<number | null>(null);
  // Live context for the model: score and reds from the event, pre-match
  // lambdas from the app's model. None of this feeds L15 (pure shotmap).
  const [score, setScore] = useState<{ home: number | null; away: number | null }>({ home: null, away: null });
  const [reds, setReds] = useState<{ home: number; away: number }>({ home: 0, away: 0 });
  const [prematch, setPrematch] = useState<{ home: number; away: number; firstHalfShare: number } | null>(null);
  // Final whistle: L15' is a projection, so it stops making sense here.
  const [finished, setFinished] = useState(false);
  // Minute being looked back at; null follows the game.
  const [back, setBack] = useState<number | null>(null);

  // Pre-match expectation does not change during the game: one read per event.
  // Failure (scraper offline, unmapped data) leaves L15' on the rate fallback.
  useEffect(() => {
    let stop = false;
    setPrematch(null);
    void readJson(`/api/sofascore/prematch?id=${eventId}`).then((body) => {
      if (stop) return;
      const p = body as { home?: unknown; away?: unknown; firstHalfShare?: unknown; fromModel?: unknown } | null;
      // Only a real model prior feeds L15'. The route falls back to typical
      // figures for unmapped leagues and flags them fromModel=false: using
      // those would be inventing a pre-match read, so the rate fallback wins.
      if (
        p?.fromModel === true &&
        typeof p.home === "number" &&
        typeof p.away === "number" &&
        typeof p.firstHalfShare === "number"
      ) {
        setPrematch({ home: p.home, away: p.away, firstHalfShare: p.firstHalfShare });
      }
    });
    return () => {
      stop = true;
    };
  }, [eventId]);

  useEffect(() => {
    let stop = false;
    // New pinned game: never show the previous game's readings while the
    // first poll is in flight.
    setStats({});
    setMomentum([]);
    setIncidents([]);
    setYellows({ home: null, away: null });
    setShots([]);
    setMinute(null);
    setScore({ home: null, away: null });
    setReds({ home: 0, away: 0 });
    setFinished(false);
    setBack(null);
    const poll = async (): Promise<void> => {
      const [statBody, graphBody, eventBody, incBody, shotBody] = await Promise.all([
        readJson(`/api/sofascore/statistics?id=${eventId}`),
        readJson(`/api/sofascore/graph?id=${eventId}`),
        readJson(`/api/sofascore/event?id=${eventId}&light=1`),
        readJson(`/api/sofascore/incidents?id=${eventId}`),
        readJson(`/api/sofascore/shotmap?id=${eventId}`),
      ]);
      if (stop) return;
      const rows = (statBody as { stats?: { name?: unknown; home?: unknown; away?: unknown }[] } | null)?.stats;
      if (Array.isArray(rows)) setStats(parseStatRows(rows));
      const pts = (graphBody as { points?: { minute?: unknown; value?: unknown }[] } | null)?.points;
      if (Array.isArray(pts)) {
        setMomentum(
          pts.flatMap((p) =>
            typeof p.minute === "number" && typeof p.value === "number" ? [{ minute: p.minute, value: p.value }] : []
          )
        );
      }
      const st = (
        eventBody as {
          state?: {
            yellows?: { home?: unknown; away?: unknown };
            minute?: unknown;
            homeGoals?: unknown;
            awayGoals?: unknown;
            reds?: { home?: unknown; away?: unknown };
            phase?: unknown;
          };
        } | null
      )?.state;
      const yh = st?.yellows && typeof st.yellows.home === "number" ? st.yellows.home : null;
      const ya = st?.yellows && typeof st.yellows.away === "number" ? st.yellows.away : null;
      setYellows({ home: yh, away: ya });
      setMinute(typeof st?.minute === "number" && Number.isFinite(st.minute) ? st.minute : null);
      setScore({
        home: typeof st?.homeGoals === "number" ? st.homeGoals : null,
        away: typeof st?.awayGoals === "number" ? st.awayGoals : null,
      });
      setReds({
        home: st?.reds && typeof st.reds.home === "number" ? st.reds.home : 0,
        away: st?.reds && typeof st.reds.away === "number" ? st.reds.away : 0,
      });
      setFinished(st?.phase === "finished");
      const inc = (incBody as { incidents?: GameIncident[] } | null)?.incidents;
      if (Array.isArray(inc)) setIncidents(inc);
      const shotList = (shotBody as { shots?: PressureShot[] } | null)?.shots;
      if (Array.isArray(shotList)) setShots(shotList);
    };
    void poll();
    const id = setInterval(() => void poll(), 60_000);
    const onVisible = (): void => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [eventId]);

  const val = (key: string): StatVals =>
    key === "__yellows" ? yellows : (stats[key] ?? { home: null, away: null });
  const pressure = useMemo(() => {
    const model =
      prematch && minute !== null && score.home !== null && score.away !== null
        ? modelNext15(shots, minute, {
            lambdaHome: prematch.home,
            lambdaAway: prematch.away,
            firstHalfShare: prematch.firstHalfShare,
            homeGoals: score.home,
            awayGoals: score.away,
            redsHome: reds.home,
            redsAway: reds.away,
          })
        : null;
    return pressureSummary(shots, minute, model, finished);
  }, [shots, minute, prematch, score, reds, finished]);

  const end = Math.max(minute ?? 0, ...momentum.map((p) => p.minute));
  const at = back ?? end;
  const until = <T extends { minute: number }>(list: T[]): T[] => (back === null ? list : list.filter((x) => x.minute <= back));
  const goalsBy = (home: boolean) => until(incidents).filter((i) => i.kind === "goal" && i.home === home).length;

  return (
    <div className="lv-stats">
      {end > 1 && (
        <section className="lv-box lv-rewind-box">
          <h4>Rebobinar</h4>
          <div className="lv-rewind">
            <input type="range" min={1} max={end} value={at} aria-label="Minuto a rever" onChange={(e) => setBack(Number(e.target.value) >= end ? null : Number(e.target.value))} />
            <span>
              {at}&apos; · {goalsBy(true)}–{goalsBy(false)}
            </span>
            {back !== null && (
              <button type="button" onClick={() => setBack(null)}>
                Agora
              </button>
            )}
          </div>
          {back !== null && <p className="lv-note">Momentum e lances até ao minuto {back}. As estatísticas em barras ficam escondidas, porque não há histórico delas por minuto.</p>}
        </section>
      )}
      <MomentumBars points={until(momentum)} incidents={until(incidents)} shots={until(shots)} home={homeName} away={awayName} />
      {back === null && pressure && <PressureValues p={pressure} home={homeName} away={awayName} finished={finished} />}
      {back === null && GROUPS.map((g) => {
        const rows = g.rows
          .map((r) => ({ ...r, v: val(r.key) }))
          .filter((r) => r.v.home !== null || r.v.away !== null);
        if (rows.length === 0) return null;
        return (
          <section key={g.title} className="lv-box">
            <h4>{g.title}</h4>
            {rows.map((r) => (
              <BarRow key={r.key} home={r.v.home} away={r.v.away} label={r.label} pct={r.pct} />
            ))}
          </section>
        );
      })}
      <Lances incidents={until(incidents)} />
    </div>
  );
}
