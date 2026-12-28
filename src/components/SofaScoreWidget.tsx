"use client";

import Icon from "@/components/Icon";
import { Crest } from "@/components/ui";
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { removeWatchedMatch } from "@/app/(app)/actions";
import type { LiveGameState } from "@/lib/sportscoreLive";
import { predictLive } from "@/lib/liveModel";

export interface MomentumPoint {
  minute: number;
  value: number;
}

interface Incident {
  minute: number;
  kind: "goal" | "red" | "yellow" | "sub" | "info";
  home: boolean;
  text: string;
}

// Shots and xG per 15-minute block, from the same shotmap feed as the xG
// race: who pressed when. Goal blocks get a ⚽, the count on each bar is the
// shots in the block.
function PressureChart({ shots, home, away }: { shots: XgShot[]; home: string; away: string }) {
  const W = 640;
  const H = 150;
  const PAD = 28;
  if (shots.length === 0) return null;
  // Bar heights are xG where the feed carries it, else plain shot counts
  // (shotmaps without xG values, e.g. women's games).
  const hasXg = shots.some((s) => s.xg !== null);
  const BLOCKS = [0, 15, 30, 45, 60, 75];
  const rows = BLOCKS.map((start) => {
    const inBlock = shots.filter((s) => s.minute >= start && (start === 75 ? s.minute <= 130 : s.minute < start + 15));
    const of = (isHome: boolean) => {
      const own = inBlock.filter((s) => s.home === isHome);
      return {
        shots: own.length,
        xg: own.reduce((n, s) => n + (s.xg ?? 0), 0),
        goals: own.filter((s) => s.goal).length,
      };
    };
    return { start, home: of(true), away: of(false) };
  });
  const value = (r: { shots: number; xg: number }): number => (hasXg ? r.xg : r.shots);
  const top = Math.max(hasXg ? 0.5 : 1, ...rows.flatMap((r) => [value(r.home), value(r.away)]));
  const slot = (W - PAD * 2) / BLOCKS.length;
  const barW = Math.min(34, slot / 2 - 6);
  const y = (v: number) => H - PAD - (v / top) * (H - PAD * 2 - 18);
  const label = (start: number) => (start === 75 ? "75'+ " : `${start}–${start + 15}'`);
  return (
    <div className="px-4 py-3">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-sky-300">{home}</span>
        <span className="text-neutral-500">Pressão ({hasXg ? "remates e xG" : "remates"} por 15&apos;)</span>
        <span className="font-medium text-red-300">{away}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Pressão de ${home} contra ${away} por período`}>
        {[0.5, 1].map((f) => (
          <line key={f} x1={PAD} y1={y(top * f)} x2={W - PAD} y2={y(top * f)} stroke="#262626" strokeWidth="1" />
        ))}
        {rows.map((r, i) => {
          const cx = PAD + slot * i + slot / 2;
          return (
            <g key={r.start}>
              {value(r.home) > 0 && (
                <rect x={cx - barW - 2} y={y(value(r.home))} width={barW} height={Math.max(1.5, H - PAD - y(value(r.home)))} rx="2" fill="#38bdf8" opacity="0.85" />
              )}
              {value(r.away) > 0 && (
                <rect x={cx + 2} y={y(value(r.away))} width={barW} height={Math.max(1.5, H - PAD - y(value(r.away)))} rx="2" fill="#f87171" opacity="0.85" />
              )}
              <text x={cx} y={H - 6} textAnchor="middle" fontSize="10" fill="#737373">
                {label(r.start)}
              </text>
              {(r.home.goals > 0 || r.away.goals > 0) && (
                <text x={cx} y={12} textAnchor="middle" fontSize="11">
                  ●{r.home.goals + r.away.goals > 1 ? r.home.goals + r.away.goals : ""}
                </text>
              )}
              {(r.home.shots > 0 || r.away.shots > 0) && (
                <text x={cx} y={y(Math.max(value(r.home), value(r.away))) - 4} textAnchor="middle" fontSize="9" fill="#a3a3a3">
                  {r.home.shots + r.away.shots} rem.
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// Share of the attack momentum in the last minutes: who has been pressing.
// Null without momentum data.
function pressureShare(points: MomentumPoint[], minutes = 10): { home: number; away: number } | null {
  if (points.length === 0) return null;
  const last = Math.max(...points.map((p) => p.minute));
  const window = points.filter((p) => p.minute >= last - minutes);
  if (window.length === 0) return null;
  let pos = 0;
  let neg = 0;
  for (const p of window) {
    if (p.value > 0) pos += p.value;
    else neg -= p.value;
  }
  const tot = pos + neg;
  if (tot <= 0) return { home: 50, away: 50 };
  return { home: (pos / tot) * 100, away: (neg / tot) * 100 };
}

interface Prematch {
  home: number;
  away: number;
  firstHalfShare: number;
  avgGoals: number | null;
  fromModel: boolean;
}

// Each side's chance of scoring again, from the pre-match expectation, the
// live state, and (when the shotmap carries xG) the pace each side is actually
// creating at. Shared by the card and the pressure alert below it.
function againProbs(
  pre: Prematch,
  state: LiveGameState,
  xg?: { home: number; away: number }
): {
  home: number;
  away: number;
  oneMore: number;
  form: { home: number; away: number; paceHome: number; paceAway: number } | null;
} {
  const p = predictLive({
    lambdaHome: pre.home,
    lambdaAway: pre.away,
    firstHalfShare: pre.firstHalfShare,
    minute: state.minute ?? 0,
    homeGoals: state.homeGoals ?? 0,
    awayGoals: state.awayGoals ?? 0,
    redsHome: state.reds.home,
    redsAway: state.reds.away,
    ...(xg ? { homeXg: xg.home, awayXg: xg.away } : {}),
  });
  return { home: p.scoresAgain.home, away: p.scoresAgain.away, oneMore: 1 - p.nextGoal.none, form: p.formMult };
}

// "Cheira a golo" thresholds: warn when the chance of one more goal reaches
// SMELL_AT, re-arm (may warn again) once it falls back under SMELL_ARM.
const SMELL_AT = 0.75;
const SMELL_ARM = 0.65;

// The goal alert: chance of at least one more goal (live model on the
// pre-match expectation), who has been pressing, and why — each reason only
// appears when its data exists.
function GoalAlert({
  eventId,
  state,
  momentum,
  recent,
  xg,
  homeName,
  awayName,
}: {
  eventId: number;
  state: LiveGameState;
  momentum: MomentumPoint[];
  recent: Incident[];
  xg: XgShot[];
  homeName: string;
  awayName: string;
}) {
  const [pre, setPre] = useState<Prematch | null>(null);
  const [muted, setMuted] = useState<boolean>(false);
  useEffect(() => {
    setMuted(isMuted(eventId));
  }, [eventId]);
  useEffect(() => {
    let stop = false;
    setPre(null);
    fetch(`/api/sofascore/prematch?id=${eventId}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: Prematch | null) => {
        if (!stop && body && typeof body.home === "number") setPre(body);
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [eventId]);
  // "Cheira a golo": one soft beep + notification when the chance of one more
  // goal crosses 75% upwards (re-arms below 65%, so an oscillating game can
  // warn again — including on the first evaluation, when the game already
  // smells). Live phase only, same toggle and per-game mute as the goal
  // alerts.
  const smell = useRef<{ id: number; fired: boolean }>({ id: eventId, fired: false });
  useEffect(() => {
    if (smell.current.id !== eventId) smell.current = { id: eventId, fired: false };
    if (!pre || state.phase !== "live" || !alertsOn() || isMuted(eventId)) return;
    const m = state.minute ?? 0;
    const hasXgNow = xg.some((s) => s.xg !== null);
    const at = (isHome: boolean): number =>
      xg.filter((s) => s.home === isHome && s.xg !== null && s.minute <= m).reduce((n, s) => n + (s.xg ?? 0), 0);
    const oneMore = againProbs(pre, state, hasXgNow ? { home: at(true), away: at(false) } : undefined).oneMore;
    if (oneMore >= SMELL_AT && !smell.current.fired) {
      smell.current.fired = true;
      const score =
        state.homeGoals !== null && state.awayGoals !== null ? `${state.homeGoals}–${state.awayGoals}` : "";
      alertUser(
        `Cheira a golo (${Math.round(oneMore * 100)}%): ${homeName} ${score} ${awayName}`.trim(),
        `O modelo dá ${Math.round(oneMore * 100)}% de haver mais um golo.`,
        false
      );
    } else if (oneMore < SMELL_ARM) {
      smell.current.fired = false;
    }
  });

  if (!pre || (state.phase !== "live" && state.phase !== "halftime")) return null;
  const minute = state.minute ?? 0;
  // Live xG actually created so far (shots up to the current minute): without
  // xG values there is no live-form nudge, only minute and score count.
  const hasXg = xg.some((s) => s.xg !== null);
  const xgAt = (isHome: boolean): number =>
    xg.filter((s) => s.home === isHome && s.xg !== null && s.minute <= minute).reduce((n, s) => n + (s.xg ?? 0), 0);
  const liveXg = hasXg ? { home: xgAt(true), away: xgAt(false) } : undefined;
  const { home: homeAgain, away: awayAgain, oneMore: pGoal, form } = againProbs(pre, state, liveXg);
  const pct = (v: number) => Math.round(v * 100);
  const hotSide = homeAgain >= 0.7 ? homeName : awayAgain >= 0.7 ? awayName : null;
  const hot = hotSide !== null;
  const pressure = pressureShare(momentum);
  const pressingHome = pressure ? pressure.home >= pressure.away : true;
  const pressingTeam = pressingHome ? homeName : awayName;
  const pressingLambda = pressingHome ? pre.home : pre.away;
  const lastGoal = recent.filter((r) => r.kind === "goal").sort((x, y) => y.minute - x.minute)[0];
  const left = Math.max(0, 90 - minute);
  const reasons: string[] = [];
  if (pre.fromModel && pre.avgGoals !== null) reasons.push(`Liga com ${pre.avgGoals.toFixed(1).replace(".", ",")} golos por jogo`);
  if (pre.fromModel) reasons.push(`Ataque forte pré-jogo (${pressingLambda.toFixed(2).replace(".", ",")} golos esperados para ${pressingTeam})`);
  if (pressure) reasons.push(`Últimos 10' a ${Math.round(pressingHome ? pressure.home : pressure.away)}% para ${pressingTeam}`);
  if (lastGoal && minute - lastGoal.minute >= 0 && minute - lastGoal.minute < 45) {
    const ago = minute - lastGoal.minute;
    reasons.push(ago === 0 ? `Golo agora mesmo (${lastGoal.text})` : `Último golo há ${ago} min (${lastGoal.text})`);
  }
  if (state.reds.home + state.reds.away > 0) reasons.push("Com menos um em campo (já contado nas contas)");
  if (form && liveXg) {
    const f2 = (v: number) => v.toFixed(2).replace(".", ",");
    const formLine = (team: string, actual: number, pace: number, mult: number): void => {
      // Small nudges stay silent: only a 5%+ move earns a line.
      if (Math.abs(mult - 1) < 0.05) return;
      const dir = mult > 1 ? "acima" : "abaixo";
      const pct = Math.round(Math.abs(mult - 1) * 100);
      reasons.push(
        `${team} a criar ${dir} do esperado (xG ${f2(actual)}, esperados ${f2(pace)} aos ${minute}'): ${mult > 1 ? "+" : "-"}${pct}% no que falta marcar`
      );
    };
    formLine(homeName, liveXg.home, form.paceHome, form.home);
    formLine(awayName, liveXg.away, form.paceAway, form.away);
  }
  if (!pre.fromModel) reasons.push("Sem dados destas equipas: base em valores típicos");

  return (
    <div className={`border-b border-white/[0.07] px-4 py-3 ${hot ? "bg-red-950/30" : ""}`}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-neutral-300">
          <Icon name={hot ? "flame" : "ball"} className="mr-1 inline-block h-3.5 w-3.5 align-[-0.15em]" />
          {hot ? `Alerta de golo (${hotSide})` : "Quem marca"}
        </p>
        <button
          type="button"
          onClick={() => setMuted(toggleMuted(eventId))}
          title={muted ? "Ligar alertas deste jogo" : "Calar este jogo (os outros continuam)"}
          className={`text-xs transition ${muted ? "text-neutral-600 hover:text-neutral-400" : "text-emerald-300 hover:text-emerald-200"}`}
        >
          <Icon name={muted ? "bellOff" : "bell"} className="h-4 w-4" />
        </button>
      </div>
      {(
        [
          [homeName, homeAgain, "bg-sky-500", "text-sky-300"],
          [awayName, awayAgain, "bg-red-500", "text-red-300"],
        ] as const
      ).map(([team, value, bar, text]) => (
        <div key={team} className="mb-1.5">
          <div className="mb-0.5 flex items-baseline justify-between gap-2">
            <span className={`min-w-0 truncate text-xs font-medium ${text}`}>{team}</span>
            <span className="shrink-0 text-sm font-extrabold tabular-nums text-neutral-100">
              {pct(value)}%
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-neutral-800">
            <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct(value)}%` }} />
          </div>
        </div>
      ))}
      <p className="mt-1 text-[11px] text-neutral-500">
        Mais 1 golo (qualquer lado): <span className="font-medium text-neutral-300">{Math.round(pGoal * 100)}%</span>
        {left > 0 ? ` · faltam ~${left} min` : ""}
      </p>
      {pressure && (
        <div className="mt-2">
          <div className="flex h-1.5 overflow-hidden rounded-full bg-neutral-800">
            <div className="bg-sky-500" style={{ width: `${pressure.home}%` }} />
            <div className="bg-red-500" style={{ width: `${pressure.away}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-neutral-500">
            Pressão <span className="font-medium text-neutral-300">{Math.round(Math.max(pressure.home, pressure.away))}%</span>{" "}
            {pressingTeam}
          </p>
        </div>
      )}
      {reasons.length > 0 && (
        <details className="mt-1.5">
          <summary className="cursor-pointer text-[11px] font-medium text-emerald-400 hover:underline">
            Porquê
          </summary>
          <ul className="mt-1 space-y-0.5 text-[11px] leading-relaxed text-neutral-400">
            {reasons.map((r, i) => (
              <li key={i}>• {r}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

interface StatRow {
  name: string;
  home: string;
  away: string;
}

// Backoff shared by a widget's polls: after consecutive failed reads the
// widget goes quiet for a few minutes instead of timing out against a dead
// scraper every 60s (a pile of 15-30s hangs is what turns a hiccup into a
// stall). Any success resets it.
const BACKOFF_AFTER = 2;
const BACKOFF_MS = 5 * 60_000;
const backoff = new Map<number, { fails: number; at: number }>();

function shouldSkip(eventId: number): boolean {
  const b = backoff.get(eventId);
  return !!b && b.fails >= BACKOFF_AFTER && Date.now() - b.at < BACKOFF_MS;
}

function noteResult(eventId: number, ok: boolean): void {
  if (ok) {
    backoff.delete(eventId);
    return;
  }
  const b = backoff.get(eventId) ?? { fails: 0, at: 0 };
  backoff.set(eventId, { fails: b.fails + 1, at: Date.now() });
}

// Goal/red/kickoff/full-time alerts (sound + browser notification) for the
// watched games. Toggled in the panel header, stored in this browser; each
// widget reads it when its minute poll brings news.
export const ALERTS_KEY = "apostas:alerts";

export function alertsOn(): boolean {
  try {
    return window.localStorage.getItem(ALERTS_KEY) === "1";
  } catch {
    return false;
  }
}

function beep(high: boolean): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = high ? [660, 880] : [440];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.start(t);
      osc.stop(t + 0.18);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 800);
  } catch {
    // No audio: the notification (if permitted) still fires.
  }
}

function alertUser(title: string, body: string, high: boolean): void {
  beep(high);
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body });
    }
  } catch {
    // Notifications blocked: the beep already fired.
  }
}

// Per-game mute (on top of the global toggle): a game with six goals beeps
// six times unless calmed. Stored in this browser.
const MUTED_KEY = "apostas:mutedGames";

function mutedIds(): Set<number> {
  try {
    const list: unknown = JSON.parse(window.localStorage.getItem(MUTED_KEY) ?? "[]");
    return new Set(Array.isArray(list) ? list.filter((n): n is number => typeof n === "number") : []);
  } catch {
    return new Set();
  }
}

export function isMuted(eventId: number): boolean {
  try {
    return mutedIds().has(eventId);
  } catch {
    return false;
  }
}

export function toggleMuted(eventId: number): boolean {
  const next = mutedIds();
  const muted = !next.has(eventId);
  if (muted) next.add(eventId);
  else next.delete(eventId);
  try {
    window.localStorage.setItem(MUTED_KEY, JSON.stringify([...next]));
  } catch {
    // Private mode: just doesn't persist.
  }
  return muted;
}

interface LineupPlayer {
  name: string;
  pos: string;
  num: number | null;
  rating: number | null;
  goals: number;
  xg: number;
  minutes: number;
  captain: boolean;
  sub: boolean;
}

interface LineupSide {
  formation: string;
  players: LineupPlayer[];
}

// Starting XIs with live ratings (collapsed: the widget is long enough).
// Rating chip: green 7+, amber 6+, red below. Goals and xG next to the name,
// used subs ("▲") and missing players as footnotes.
function Lineups({
  home,
  away,
  homeName,
  awayName,
  missing,
}: {
  home: LineupSide;
  away: LineupSide;
  homeName: string;
  awayName: string;
  missing: { name: string; home: boolean }[];
}) {
  const chip = (r: number | null): string =>
    r === null
      ? "bg-neutral-800 text-neutral-500"
      : r >= 7
        ? "bg-emerald-600/20 text-emerald-300"
        : r >= 6
          ? "bg-emerald-600/20 text-emerald-300"
          : "bg-red-600/20 text-red-300";
  const column = (side: LineupSide, team: string, color: string) => {
    const starters = side.players.filter((p) => !p.sub);
    const used = side.players.filter((p) => p.sub && p.minutes > 0);
    return (
      <div className="min-w-0 flex-1">
        <p className={`mb-1.5 truncate text-xs font-medium ${color}`}>
          {team} {side.formation && <span className="font-normal text-neutral-500">· {side.formation}</span>}
        </p>
        <ul className="space-y-1">
          {starters.map((p, i) => (
            // Names alone are not unique: the feed sometimes lists a player
            // twice (e.g. after an early tactical reshuffle).
            <li key={`${p.name}-${p.num ?? i}`} className="flex items-center gap-1.5 text-xs">
              <span className={`w-7 shrink-0 rounded px-1 py-0.5 text-center text-[10px] font-bold ${chip(p.rating)}`}>
                {p.rating !== null ? p.rating.toFixed(1).replace(".", ",") : "–"}
              </span>
              <span className="min-w-0 flex-1 truncate text-neutral-200">
                {p.num !== null && <span className="mr-1 text-neutral-600">{p.num}</span>}
                {p.name}
                {p.captain && <span className="ml-1 text-[10px] text-emerald-400">C</span>}
                {p.goals > 0 && <span className="ml-1 text-[10px]"><Icon name="ball" className="inline-block h-3 w-3" />{p.goals > 1 ? p.goals : ""}</span>}
              </span>
              {p.xg >= 0.15 && (
                <span className="shrink-0 text-[10px] text-neutral-500">xG {p.xg.toFixed(2).replace(".", ",")}</span>
              )}
            </li>
          ))}
        </ul>
        {used.length > 0 && (
          <p className="mt-1.5 truncate text-[11px] text-neutral-500">
            <span className="text-emerald-400">▲</span> {used.map((p) => p.name).join(", ")}
          </p>
        )}
      </div>
    );
  };
  const missingHome = missing.filter((m) => m.home).map((m) => m.name);
  const missingAway = missing.filter((m) => !m.home).map((m) => m.name);
  return (
    <details className="border-t border-white/[0.07] px-4 py-2.5">
      <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-neutral-500 hover:text-neutral-300">
        Onzes e notas
      </summary>
      <div className="mt-2 flex gap-4">
        {column(home, homeName, "text-sky-300")}
        {column(away, awayName, "text-red-300")}
      </div>
      {(missingHome.length > 0 || missingAway.length > 0) && (
        <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
          Ausentes:{" "}
          {[
            missingHome.length > 0 ? `${homeName} (${missingHome.join(", ")})` : "",
            missingAway.length > 0 ? `${awayName} (${missingAway.join(", ")})` : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </details>
  );
}

interface XgShot {
  minute: number;
  home: boolean;
  xg: number | null;
  goal: boolean;
}

// Cumulative xG race chart (SofaScore shotmap: every shot has its minute and
// xG): solid step lines for what each side actually created, dashed straight
// lines for the pre-match projection (expected goals spread over 90') when
// the caller knows it. Under it, each side vs its own projection pace.
// Dynamic bits: lines draw in on mount, goal shots get a dot, a dashed cursor
// marks the current minute, and hovering the chart reads each side's xG at
// that minute in the caption below.
function XgChart({
  shots,
  home,
  away,
  minute,
  expectedHome,
  expectedAway,
}: {
  shots: XgShot[];
  home: string;
  away: string;
  minute: number | null;
  expectedHome: number | null;
  expectedAway: number | null;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 200;
  const PAD = 28;
  if (shots.length === 0) return null;
  // Without any xG values there is no race to draw (the pressure chart below
  // still works on shot counts).
  if (!shots.some((s) => s.xg !== null)) return null;
  const total = (isHome: boolean) => shots.filter((s) => s.home === isHome).reduce((n, s) => n + (s.xg ?? 0), 0);
  const totalHome = total(true);
  const totalAway = total(false);
  const top = Math.max(1, totalHome, totalAway, expectedHome ?? 0, expectedAway ?? 0) * 1.08;
  const lastMinute = Math.max(90, ...shots.map((s) => s.minute));
  const x = (m: number) => PAD + (Math.min(m, lastMinute) / lastMinute) * (W - PAD * 2);
  const y = (v: number) => H - PAD - (v / top) * (H - PAD * 2);
  // Step-after path: flat until the shot's minute, then up by its xG.
  const race = (isHome: boolean): string => {
    let d = `M${x(0).toFixed(1)},${y(0).toFixed(1)}`;
    let acc = 0;
    for (const s of shots) {
      if (s.home !== isHome) continue;
      acc += s.xg ?? 0;
      d += ` H${x(s.minute).toFixed(1)} V${y(acc).toFixed(1)}`;
    }
    d += ` H${x(lastMinute).toFixed(1)}`;
    return d;
  };
  // Cumulative xG of one side up to (and including) a minute.
  const atMinute = (isHome: boolean, m: number): number =>
    shots.filter((s) => s.home === isHome && s.minute <= m).reduce((n, s) => n + (s.xg ?? 0), 0);
  // Where each side's line sits at the end (for the value dots).
  const endOf = (isHome: boolean): { m: number; v: number } => {
    const own = shots.filter((s) => s.home === isHome);
    const last = own[own.length - 1];
    return { m: last ? last.minute : 0, v: own.reduce((n, s) => n + (s.xg ?? 0), 0) };
  };
  const endHome = endOf(true);
  const endAway = endOf(false);
  const pace = (expected: number): string =>
    `M${x(0).toFixed(1)},${y(0).toFixed(1)} L${x(90).toFixed(1)},${y(expected).toFixed(1)}`;
  const ticks = [15, 30, 45, 60, 75, 90].filter((t) => t <= lastMinute);
  const fmt = (v: number) => v.toFixed(2).replace(".", ",");
  const onMove = (e: ReactMouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = (e.clientX - rect.left) / rect.width;
    const m = ((frac * W - PAD) / (W - PAD * 2)) * lastMinute;
    setHover(Math.round(Math.max(0, Math.min(lastMinute, m))));
  };
  const vsPace = (actual: number, expected: number | null): string | null => {
    if (expected === null || minute === null || minute <= 0) return null;
    const proj = (expected * Math.min(minute, 90)) / 90;
    if (proj < 0.05) return null;
    const pct = Math.round(((actual - proj) / proj) * 100);
    return pct >= 0 ? `${pct}% acima do esperado` : `${-pct}% abaixo do esperado`;
  };
  const homeNote = vsPace(totalHome, expectedHome);
  const awayNote = vsPace(totalAway, expectedAway);
  const caption =
    hover !== null ? (
      <>
        <span className="font-semibold text-neutral-200">{hover}&apos;</span>
        {" · "}
        <span className="text-sky-300">{fmt(atMinute(true, hover))}</span>
        {" – "}
        <span className="text-red-300">{fmt(atMinute(false, hover))}</span>
      </>
    ) : (
      [homeNote && `${home} ${homeNote}`, awayNote && `${away} ${awayNote}`].filter(Boolean).join(" · ") || (
        <span className="text-neutral-600">Passa o rato para ver o xG a cada minuto</span>
      )
    );
  return (
    <div className="px-4 py-3">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-sky-300">
          {home} <span className="ml-1 font-bold text-neutral-100">{fmt(totalHome)}</span>
        </span>
        <span className="text-neutral-500">xG (acumulado)</span>
        <span className="font-medium text-red-300">
          <span className="mr-1 font-bold text-neutral-100">{fmt(totalAway)}</span>
          {away}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full cursor-crosshair"
        role="img"
        aria-label={`xG acumulado de ${home} contra ${away}`}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={PAD} y1={y(top * f)} x2={W - PAD} y2={y(top * f)} stroke="#262626" strokeWidth="1" />
        ))}
        <text x={PAD - 4} y={y(top) + 3} textAnchor="end" fontSize="10" fill="#737373">
          {top.toFixed(2).replace(".", ",")}
        </text>
        {expectedHome !== null && (
          <path d={pace(expectedHome)} fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="6 4" opacity="0.55" />
        )}
        {expectedAway !== null && (
          <path d={pace(expectedAway)} fill="none" stroke="#f87171" strokeWidth="1.5" strokeDasharray="6 4" opacity="0.55" />
        )}
        {/* Soft glow under each line, then the crisp line on top. */}
        <path d={race(false)} fill="none" stroke="#f87171" strokeWidth="6" opacity="0.18" strokeLinecap="round" />
        <path d={race(true)} fill="none" stroke="#38bdf8" strokeWidth="6" opacity="0.18" strokeLinecap="round" />
        <path d={race(false)} pathLength={1} className="xg-draw" fill="none" stroke="#f87171" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d={race(true)} pathLength={1} className="xg-draw" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {/* Goal shots get a white-ringed dot on their side's line. */}
        {shots.flatMap((s, i) =>
          s.goal
            ? [
                <circle
                  key={i}
                  cx={x(s.minute)}
                  cy={y(atMinute(s.home, s.minute))}
                  r="4.5"
                  fill={s.home ? "#38bdf8" : "#f87171"}
                  stroke="#0a0a0a"
                  strokeWidth="1.5"
                />,
              ]
            : []
        )}
        {/* Value dots where each race ends. */}
        <circle cx={x(endHome.m)} cy={y(endHome.v)} r="3.5" fill="#38bdf8" stroke="#0a0a0a" strokeWidth="1.5" />
        <circle cx={x(endAway.m)} cy={y(endAway.v)} r="3.5" fill="#f87171" stroke="#0a0a0a" strokeWidth="1.5" />
        {/* Current-minute cursor. */}
        {minute !== null && minute > 0 && (
          <g>
            <line x1={x(minute)} y1={PAD - 6} x2={x(minute)} y2={H - PAD} stroke="#a3a3a3" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
            <circle cx={x(minute)} cy={PAD - 8} r="2.5" fill="#a3a3a3" opacity="0.9" />
          </g>
        )}
        {/* Hover cursor + dots on both lines. */}
        {hover !== null && (
          <g>
            <line x1={x(hover)} y1={PAD - 6} x2={x(hover)} y2={H - PAD} stroke="#737373" strokeWidth="1" opacity="0.8" />
            <circle cx={x(hover)} cy={y(atMinute(true, hover))} r="3.5" fill="#38bdf8" stroke="#0a0a0a" strokeWidth="1.5" />
            <circle cx={x(hover)} cy={y(atMinute(false, hover))} r="3.5" fill="#f87171" stroke="#0a0a0a" strokeWidth="1.5" />
          </g>
        )}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} y1={H - PAD + 4} x2={x(t)} y2={H - PAD + 8} stroke="#525252" strokeWidth="1" />
            <text x={x(t)} y={H - 6} textAnchor="middle" fontSize="10" fill="#737373">
              {t}&apos;
            </text>
          </g>
        ))}
      </svg>
      <p className="mt-1 min-h-4 text-center text-[11px] text-neutral-400">{caption}</p>
    </div>
  );
}

// Attack-momentum chart (SofaScore style: above the line = home pushing,
// below = away), drawn from /api/sofascore/graph. The fill is split by side
// (blue above, red below), the line draws itself in, a dashed cursor marks
// the current minute, and hovering reads the pressure at that minute.
export function MomentumChart({
  points,
  home,
  away,
  minute,
}: {
  points: MomentumPoint[];
  home: string;
  away: string;
  minute: number | null;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 200;
  const PAD = 28;
  if (points.length === 0) return null;
  const maxMinute = Math.max(90, ...points.map((p) => p.minute));
  const maxAbs = Math.max(10, ...points.map((p) => Math.abs(p.value)));
  const x = (m: number) => PAD + (Math.min(m, maxMinute) / maxMinute) * (W - PAD * 2);
  const y = (v: number) => H / 2 - (v / maxAbs) * (H / 2 - PAD);
  const line = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.minute).toFixed(1)},${y(p.value).toFixed(1)}`)
    .join(" ");
  // One fill polygon per side, cutting segments at the zero crossings so blue
  // never dips below the line nor red above it.
  const sideFill = (above: boolean): string => {
    const inside = (v: number) => (above ? v > 0 : v < 0);
    let d = "";
    let open = false;
    const close = (m: number) => {
      d += ` L${x(m).toFixed(1)},${(H / 2).toFixed(1)} Z`;
      open = false;
    };
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (i > 0) {
        const q = points[i - 1];
        if (inside(q.value) !== inside(p.value)) {
          const t = Math.abs(q.value) / (Math.abs(q.value) + Math.abs(p.value) || 1);
          const mc = q.minute + t * (p.minute - q.minute);
          if (open) close(mc);
          if (inside(p.value)) {
            d += ` M${x(mc).toFixed(1)},${(H / 2).toFixed(1)} L${x(p.minute).toFixed(1)},${y(p.value).toFixed(1)}`;
            open = true;
          }
          continue;
        }
      }
      if (inside(p.value)) {
        d += open
          ? ` L${x(p.minute).toFixed(1)},${y(p.value).toFixed(1)}`
          : ` M${x(p.minute).toFixed(1)},${(H / 2).toFixed(1)} L${x(p.minute).toFixed(1)},${y(p.value).toFixed(1)}`;
        open = true;
      } else if (open) {
        close(p.minute);
      }
    }
    if (open) close(points[points.length - 1].minute);
    return d;
  };
  const ticks = [15, 30, 45, 60, 75, 90].filter((t) => t <= maxMinute);
  const nearest = (m: number): MomentumPoint =>
    points.reduce((a, b) => (Math.abs(b.minute - m) < Math.abs(a.minute - m) ? b : a));
  const onMove = (e: ReactMouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = (e.clientX - rect.left) / rect.width;
    const m = ((frac * W - PAD) / (W - PAD * 2)) * maxMinute;
    setHover(Math.round(Math.max(0, Math.min(maxMinute, m))));
  };
  const hp = hover !== null ? nearest(hover) : null;
  return (
    <div className="px-4 py-3">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-sky-300">{home}</span>
        <span className="text-neutral-500">Momentum</span>
        <span className="font-medium text-red-300">{away}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full cursor-crosshair"
        role="img"
        aria-label={`Momentum de ${home} contra ${away}`}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        <line x1={PAD} y1={H / 2} x2={W - PAD} y2={H / 2} stroke="#525252" strokeWidth="1" />
        <path d={sideFill(true)} fill="#38bdf8" opacity="0.28" />
        <path d={sideFill(false)} fill="#f87171" opacity="0.28" />
        <path d={line} pathLength={1} className="chart-draw" fill="none" stroke="#e5e5e5" strokeWidth="1.5" />
        {minute !== null && minute > 0 && (
          <line
            x1={x(minute)}
            y1={PAD - 14}
            x2={x(minute)}
            y2={H - PAD}
            stroke="#a3a3a3"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.7"
          />
        )}
        {hp !== null && (
          <g>
            <line x1={x(hp.minute)} y1={PAD - 14} x2={x(hp.minute)} y2={H - PAD} stroke="#737373" strokeWidth="1" opacity="0.8" />
            <circle cx={x(hp.minute)} cy={y(hp.value)} r="3.5" fill="#e5e5e5" stroke="#0a0a0a" strokeWidth="1.5" />
          </g>
        )}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} y1={H - PAD + 4} x2={x(t)} y2={H - PAD + 8} stroke="#525252" strokeWidth="1" />
            <text x={x(t)} y={H - 6} textAnchor="middle" fontSize="10" fill="#737373">
              {t}&apos;
            </text>
          </g>
        ))}
      </svg>
      <p className="mt-1 min-h-4 text-center text-[11px] text-neutral-400">
        {hp !== null ? (
          <>
            <span className="font-semibold text-neutral-200">{Math.round(hp.minute)}&apos;</span>
            {" · pressão "}
            {hp.value >= 0 ? (
              <span className="text-sky-300">{home}</span>
            ) : (
              <span className="text-red-300">{away}</span>
            )}
          </>
        ) : (
          <span className="text-neutral-600">Passa o rato para ver a pressão a cada minuto</span>
        )}
      </p>
    </div>
  );
}

const INCIDENT_ICON = { goal: "⚽", red: "🟥", yellow: "🟨", sub: "🔄", info: "·" } as const;

// Goal moment: when the score changes, the card glows and a banner drops in
// (both fade out by themselves, so no timers). The first score seen is not a goal.
function GoalFlash({ score }: { score: string | null }) {
  const [seen, setSeen] = useState(score);
  const [n, setN] = useState(0);
  if (seen !== score) {
    setSeen(score);
    if (seen !== null && score !== null) setN((k) => k + 1);
  }
  if (n === 0) return null;
  return (
    <div key={n} aria-hidden>
      <span className="goal-glow" />
      <span className="goal-banner">GOLO</span>
    </div>
  );
}

// Dots on a 0–90' line: goals, cards and subs from the recent incidents.
function Timeline({ incidents, homeName, awayName }: { incidents: Incident[]; homeName: string; awayName: string }) {
  const marks = incidents.filter((i) => i.kind === "goal" || i.kind === "red" || i.kind === "yellow");
  if (marks.length === 0) return null;
  const colour = (k: Incident["kind"]): string =>
    k === "goal" ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]" : k === "red" ? "bg-red-500" : "bg-amber-300";
  return (
    <div className="px-4 pb-3 pt-2">
      <div className="relative h-8">
        <span aria-hidden className="absolute left-0 right-0 top-1/2 h-px bg-white/15" />
        {[0, 45, 90].map((m) => (
          <span key={m} className="absolute top-1/2 -translate-x-1/2 translate-y-2 text-[9px] text-neutral-600" style={{ left: `${(m / 90) * 100}%` }}>
            {m}&apos;
          </span>
        ))}
        {marks.map((m, k) => (
          <span
            key={`${m.minute}-${k}`}
            title={`${m.minute}' ${m.text} · ${m.home ? homeName : awayName}`}
            className={`tl-dot absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#0a0f18] ${colour(m.kind)}`}
            style={{ left: `${Math.min(100, (m.minute / 90) * 100)}%`, top: m.home ? "25%" : "75%" }}
          />
        ))}
      </div>
    </div>
  );
}

// Live 2D match tracker from SofaScore (attack momentum / live map), the same
// frame the SofaScore match page itself embeds:
//   https://www.sofascore.com/api/v1/event/{id}/live-match-tracker/en/invert-teams/false
// It sends no X-Frame-Options / CSP frame-ancestors, so it embeds directly.
// Around it: live scoreboard, momentum chart, recent incidents and match
// statistics — all through /api/sofascore/*, refreshed every minute.
export default function SofaScoreWidget({
  eventId,
  home,
  away,
  expectedHome,
  expectedAway,
  watchedId,
  onFinished,
}: {
  eventId: number;
  home?: string;
  away?: string;
  // Pre-match expected goals (the live calculator knows them): dashed
  // projection lines. Without them the chart shows actual xG only.
  expectedHome?: number | null;
  expectedAway?: number | null;
  // Row id in watched_matches (Jogos page only): at the final whistle the
  // widget removes the row itself — one cheap DELETE on the existing minute
  // poll, no extra reads. onFinished hides the card without a reload.
  watchedId?: string;
  onFinished?: (eventId: number) => void;
}) {
  const [state, setState] = useState<LiveGameState | null>(null);
  const [hasTracker, setHasTracker] = useState<boolean | null>(null);
  const [kickoff, setKickoff] = useState<string | null>(null);
  const [recent, setRecent] = useState<Incident[]>([]);
  const [momentum, setMomentum] = useState<MomentumPoint[] | null>(null);
  const [stats, setStats] = useState<StatRow[] | null>(null);
  const [xg, setXg] = useState<XgShot[] | null>(null);
  // Fake-3D tilt of the 2D tracker (the embed is cross-origin: its inside
  // cannot be re-rendered, only tilted). Persisted in this browser, read after
  // mount so the server render matches (hydration).
  const [tilt, setTilt] = useState<boolean>(false);
  // Some tracker views come out cramped (SofaScore switches the map mode on
  // its own and its inside cannot be restyled): the map can hide, keeping the
  // charts below. Same hydration rule as above.
  const [showMap, setShowMap] = useState<boolean>(true);
  useEffect(() => {
    try {
      setTilt(window.localStorage.getItem("apostas:pitch3d") === "1");
      setShowMap(window.localStorage.getItem("apostas:showmap") !== "0");
    } catch {
      // Private mode: preferences just don't persist.
    }
  }, []);
  const [lineups, setLineups] = useState<{
    home: LineupSide | null;
    away: LineupSide | null;
    missing: { name: string; home: boolean }[];
  } | null>(null);

  // Final-whistle retirement (Jogos cards only): fires once per mount.
  const retiredRef = useRef(false);
  const finishedCb = useRef(onFinished);
  finishedCb.current = onFinished;

  useEffect(() => {
    let stop = false;
    const poll = async () => {
      // Backing off: while the scraper is down, don't pile timed-out reads
      // onto its queue every minute (they amplify the stall).
      if (shouldSkip(eventId)) return;
      try {
        const res = await fetch(`/api/sofascore/event?id=${eventId}`, { cache: "no-store" });
        if (stop || !res.ok) {
          noteResult(eventId, false);
          return;
        }
        const body = await res.json();
        if (body?.state) {
          setState(body.state as LiveGameState);
          noteResult(eventId, true);
          // Final whistle on a Jogos card: leave Jogos by itself (once).
          const phase = (body.state as LiveGameState).phase;
          if (phase === "finished" && watchedId && !retiredRef.current) {
            retiredRef.current = true;
            removeWatchedMatch(watchedId).catch(() => {});
            finishedCb.current?.(eventId);
          }
        } else {
          noteResult(eventId, false);
        }
        if (typeof body?.meta?.kickoff === "string" && !stop) setKickoff(body.meta.kickoff);
        if (typeof body?.hasTracker === "boolean" && !stop) setHasTracker(body.hasTracker);
        if (Array.isArray(body?.recent) && !stop) setRecent(body.recent as Incident[]);
      } catch {
        // Offline scraper: the tracker below still tries on its own.
        noteResult(eventId, false);
      }
    };
    void poll();
    const id = setInterval(() => void poll(), 60_000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [eventId, watchedId]);

  // Momentum + statistics + xG load once each, then refresh on a slow poll
  // (graphs redrawn every minute would flicker). Skipped while backing off.
  useEffect(() => {
    let stop = false;
    const loadGraph = () => {
      if (shouldSkip(eventId)) return;
      fetch(`/api/sofascore/graph?id=${eventId}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { points?: MomentumPoint[] } | null) => {
          if (!stop && body && Array.isArray(body.points)) setMomentum(body.points);
        })
        .catch(() => {});
      fetch(`/api/sofascore/statistics?id=${eventId}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { stats?: StatRow[] } | null) => {
          if (!stop && body && Array.isArray(body.stats)) setStats(body.stats);
        })
        .catch(() => {});
      fetch(`/api/sofascore/shotmap?id=${eventId}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { shots?: XgShot[] } | null) => {
          if (!stop && body && Array.isArray(body.shots)) setXg(body.shots);
        })
        .catch(() => {});
      fetch(`/api/sofascore/lineups?id=${eventId}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (body: { home?: LineupSide | null; away?: LineupSide | null; missing?: { name: string; home: boolean }[] } | null) => {
            if (!stop && body && (body.home || body.away)) setLineups({ home: body.home ?? null, away: body.away ?? null, missing: body.missing ?? [] });
          }
        )
        .catch(() => {});
    };
    loadGraph();
    const id = setInterval(loadGraph, 120_000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [eventId]);

  // Kickoff time for upcoming games ("Por começar · Amanhã 19:45"): the event
  // route already returns it as meta, timezone-free ISO (UTC).
  const kickoffLabel = (iso: string): string => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const parts = new Intl.DateTimeFormat("pt-PT", {
      timeZone: "Europe/Lisbon",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(d);
    const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
    const day = new Date();
    const today = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const that = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diffDays = Math.round((that.getTime() - today.getTime()) / 86_400_000);
    const when = diffDays <= 0 ? "Hoje" : diffDays === 1 ? "Amanhã" : `${get("day")}/${get("month")}`;
    return `${when} ${get("hour")}:${get("minute")}`;
  };

  const homeName = home || state?.homeName || "Casa";
  const awayName = away || state?.awayName || "Fora";
  // Alerts compare each poll against the previous one: goals (and who scored
  // them), red cards, kickoff and full time. The first reading only sets the
  // baseline.
  const prevAlert = useRef<{
    score: string;
    homeGoals: number | null;
    awayGoals: number | null;
  } | null>(null);
  useEffect(() => {
    if (!state) return;
    const score =
      state.homeGoals !== null && state.awayGoals !== null ? `${state.homeGoals}–${state.awayGoals}` : "?";
    const prev = prevAlert.current;
    prevAlert.current = { score, homeGoals: state.homeGoals, awayGoals: state.awayGoals };
    if (!prev || !alertsOn() || isMuted(eventId)) return;
    const title = `${homeName} ${score === "?" ? "" : score} ${awayName}`.trim();
    // Only goals alert: kickoff, halftime, full time, reds and pressure
    // crossings stay silent by choice.
    if (
      score !== "?" &&
      prev.score !== "?" &&
      score !== prev.score &&
      state.homeGoals !== null &&
      state.awayGoals !== null &&
      prev.homeGoals !== null &&
      prev.awayGoals !== null
    ) {
      const scorer =
        state.homeGoals > prev.homeGoals ? homeName : state.awayGoals > prev.awayGoals ? awayName : null;
      alertUser(
        scorer ? `⚽ Golo ${scorer}! ${title}` : `⚽ Golo! ${title}`,
        scorer ? `Marcou ${scorer}.` : `Novo resultado no jogo que estás a seguir.`,
        true
      );
    }
  }, [state, homeName, awayName, eventId]);
  const score =
    state && state.homeGoals !== null && state.awayGoals !== null
      ? `${state.homeGoals}–${state.awayGoals}`
      : null;
  const xgShots = xg ?? [];
  const hasXg = xgShots.some((s) => s.xg !== null);
  const xgTotal = (isHome: boolean): number =>
    xgShots.filter((s) => s.home === isHome).reduce((n, s) => n + (s.xg ?? 0), 0);
  const phase =
    !state || state.phase === "live"
      ? state?.minute !== null && state?.minute !== undefined
        ? `${state.minute}'`
        : "Em direto"
      : state.phase === "halftime"
        ? "Intervalo"
        : state.phase === "finished"
          ? "Terminado"
          : state.phase === "upcoming"
            ? kickoff
              ? `Por começar · ${kickoffLabel(kickoff)}`
              : "Por começar"
            : state.raw.statusText || "";

  return (
    <div
      className={`w-full overflow-hidden glass ${
        state?.phase === "live" ? "game-live" : state?.phase === "halftime" ? "game-half" : state?.phase === "upcoming" ? "game-upcoming" : ""
      }`}
    >
      <GoalFlash score={score} />
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-white/[0.07] bg-gradient-to-b from-emerald-500/[0.08] via-white/[0.03] to-transparent px-4 py-3">
        <div className="flex min-w-0 items-center justify-end gap-2.5">
          <p className="min-w-0 truncate text-right text-base font-bold text-sky-200 sm:text-lg">
            {homeName}
            {state && state.reds.home > 0 && <span aria-label={`${state.reds.home} vermelho`} className="card-mark card-mark-red ml-1" />}
          </p>
          <Crest name={homeName} size={38} teamId={state?.homeId} />
        </div>
        <div className="flex flex-col items-center px-1">
          {score !== null ? (
            <span key={score} className="score-pop font-display text-4xl font-extrabold tabular-nums tracking-tight text-neutral-50 drop-shadow-[0_0_14px_rgba(255,255,255,0.25)]">
              {score}
            </span>
          ) : (
            <span className="text-sm font-semibold text-neutral-500">vs</span>
          )}
          {xg !== null && xg.length > 0 && hasXg && (
            <span className="text-[10px] tabular-nums text-neutral-500">
              xG {xgTotal(true).toFixed(2).replace(".", ",")}–{xgTotal(false).toFixed(2).replace(".", ",")}
            </span>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-2.5">
          <Crest name={awayName} size={38} teamId={state?.awayId} />
          <p className="min-w-0 flex-1 truncate text-base font-bold text-red-200 sm:text-lg">
            {state && state.reds.away > 0 && <span aria-label={`${state.reds.away} vermelho`} className="card-mark card-mark-red mr-1" />}
            {awayName}
          </p>
          {phase && (
            <span
              className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                state?.phase === "live"
                  ? "bg-red-500/15 text-red-300"
                  : state?.phase === "halftime"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-neutral-800 text-neutral-400"
              }`}
            >
              {state?.phase === "live" && (
                <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
              )}
              {phase}
            </span>
          )}
        </div>
      </div>

      {hasXg && (
        <div className="px-4 pt-2.5" title="Quota de xG de cada equipa">
          <div className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="bar-grow h-full bg-sky-400" style={{ width: `${(xgTotal(true) / ((xgTotal(true) + xgTotal(false)) || 1)) * 100}%` }} />
            <div className="bar-grow h-full bg-red-400" style={{ width: `${(xgTotal(false) / ((xgTotal(true) + xgTotal(false)) || 1)) * 100}%` }} />
          </div>
        </div>
      )}
      <Timeline incidents={recent} homeName={homeName} awayName={awayName} />

      {state && (state.phase === "live" || state.phase === "halftime") && (
        <GoalAlert
          eventId={eventId}
          state={state}
          momentum={momentum ?? []}
          recent={recent}
          xg={xg ?? []}
          homeName={homeName}
          awayName={awayName}
        />
      )}

      {hasTracker !== false && showMap && (
        <div className="relative overflow-hidden border-b border-white/[0.07] bg-black" style={{ perspective: "1100px" }}>
          <iframe
            src={`https://www.sofascore.com/api/v1/event/${eventId}/live-match-tracker/en/invert-teams/false`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            title={`SofaScore live tracker · evento ${eventId}`}
            className="h-[320px] w-full border-0 transition-transform duration-500"
            style={{
              overflow: "hidden",
              transform: tilt ? "rotateX(24deg) scale(0.98)" : undefined,
              transformOrigin: "center bottom",
            }}
          />
          {/* Vignette + live pill float above the embed (it is cross-origin,
              so its inside cannot be restyled — this frames it instead). */}
          <div aria-hidden className="pointer-events-none absolute inset-0 shadow-[inset_0_0_60px_rgba(0,0,0,0.55)]" />
          <button
            type="button"
            onClick={() => {
              setTilt((v) => {
                const next = !v;
                try {
                  window.localStorage.setItem("apostas:pitch3d", next ? "1" : "0");
                } catch {
                  // Private mode: preference just doesn't persist.
                }
                return next;
              });
            }}
            title={tilt ? "Voltar ao mapa plano" : "Ver o campo inclinado (efeito 3D)"}
            className={`absolute top-2 right-2 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 backdrop-blur-sm transition ${
              tilt
                ? "bg-sky-500/20 text-sky-300 ring-sky-500/40"
                : "bg-black/70 text-neutral-400 ring-neutral-700 hover:text-neutral-200"
            }`}
          >
            ⤢ 3D
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                window.localStorage.setItem("apostas:showmap", "0");
              } catch {
                // Private mode: preference just doesn't persist.
              }
              setShowMap(false);
            }}
            title="Esconder o mapa (mantém o resto)"
            className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-bold text-neutral-400 ring-1 ring-neutral-700 backdrop-blur-sm transition hover:text-neutral-200"
          >
            Esconder mapa
          </button>
          {state?.phase === "live" && (
            <span className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-bold text-red-300 ring-1 ring-red-500/40 backdrop-blur-sm">
              <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
              EM DIRETO{state.minute !== null && state.minute !== undefined ? ` · ${state.minute}'` : ""}
            </span>
          )}
        </div>
      )}

      {hasTracker !== false && !showMap && (
        <div className="border-b border-white/[0.07] px-4 py-2 text-center">
          <button
            type="button"
            onClick={() => {
              try {
                window.localStorage.setItem("apostas:showmap", "1");
              } catch {
                // Private mode: preference just doesn't persist.
              }
              setShowMap(true);
            }}
            className="text-[11px] font-medium text-neutral-500 hover:text-neutral-300 hover:underline"
          >
            <Icon name="map" className="mr-1 inline-block h-3.5 w-3.5 align-[-0.15em]" />Mostrar mapa
          </button>
        </div>
      )}
      {momentum && momentum.length > 0 && (
        <div>
          <MomentumChart points={momentum} home={homeName} away={awayName} minute={state?.minute ?? null} />
          {hasTracker === false && (
            <p className="px-4 pb-1 text-center text-[11px] text-neutral-600">
              Sem mapa ao vivo para este jogo: só momentum.
            </p>
          )}
        </div>
      )}
      {xg !== null && xg.length > 0 && (
        <div className="border-t border-white/[0.07]">
          <XgChart
            shots={xg}
            home={homeName}
            away={awayName}
            minute={state?.minute ?? null}
            expectedHome={expectedHome ?? null}
            expectedAway={expectedAway ?? null}
          />
          <PressureChart shots={xg} home={homeName} away={awayName} />
        </div>
      )}
      {hasTracker === false && (!momentum || momentum.length === 0) && (
        <p className="px-4 py-8 text-center text-xs text-neutral-500">
          Sem mapa nem momentum para este jogo no SofaScore.
        </p>
      )}

      {lineups && lineups.home && lineups.away && (
        <Lineups home={lineups.home} away={lineups.away} homeName={homeName} awayName={awayName} missing={lineups.missing} />
      )}

      {recent.length > 0 && (
        <div className="border-t border-white/[0.07] px-4 py-2.5">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Últimos eventos</p>
          <ul className="space-y-1">
            {recent.map((inc, i) => (
              <li key={`${inc.minute}-${i}`} className="flex items-center gap-2 text-xs">
                <span className="w-8 shrink-0 text-right font-semibold text-neutral-400">{inc.minute}&apos;</span>
                <span aria-hidden>{INCIDENT_ICON[inc.kind] ?? "·"}</span>
                <span className="min-w-0 flex-1 truncate text-neutral-200">
                  {inc.text}
                  <span className="ml-1.5 text-[10px] text-neutral-500">{inc.home ? homeName : awayName}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {stats && stats.length > 0 && (
        <div className="border-t border-white/[0.07] px-4 py-2.5">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Estatísticas</p>
          <dl className="space-y-1">
            {stats.map((row) => (
              <div key={row.name} className="flex items-center gap-2 text-xs">
                <span className="w-14 shrink-0 text-right font-medium text-neutral-200">{row.home}</span>
                <span className="min-w-0 flex-1 truncate text-center text-neutral-500">{row.name}</span>
                <span className="w-14 shrink-0 font-medium text-neutral-200">{row.away}</span>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className="border-t border-white/[0.07] px-4 py-2.5 text-center">
        <a
          href={`https://www.sofascore.com/football/match/#/id:${eventId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium text-emerald-400 hover:underline"
        >
          Abrir o jogo no SofaScore →
        </a>
      </div>
    </div>
  );
}
