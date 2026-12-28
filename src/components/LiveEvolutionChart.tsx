"use client";

import Icon from "@/components/Icon";
import { useEffect, useMemo, useState } from "react";
import { CHART } from "@/lib/chartTheme";

// Live evolution chart for one synced game: one snapshot per minute poll
// (score, cards, cumulative stats, accumulated xG), drawn as history. The
// model series are recomputed per snapshot from the same inputs (never
// invented): what the model said at each minute. Missing readings leave gaps.
export interface EvoSnap {
  minute: number;
  hg: number;
  ag: number;
  rh: number;
  ra: number;
  stats: Record<string, { home: number | null; away: number | null }>;
  xgH: number | null;
  xgA: number | null;
  // Which half the reading belongs to (null when unknown, e.g. old stored
  // snapshots): first-half stoppage plots left of the break, never past it.
  half: 1 | 2 | null;
}

// Where a snapshot plots on the time axis: first-half stoppage (45+2'
// reads as 47) belongs to the first half, so it clamps to the break line.
// The tooltip still shows the real minute. Exported for tests.
export function plotMinute(s: Pick<EvoSnap, "minute" | "half">): number {
  return s.half === 1 && s.minute > 45 ? 45 : s.minute;
}

export interface EvoModel {
  mais1: number | null;
  over25: number | null;
  btts: number | null;
  exp: number | null;
}

// Parses one statistics reading into snapshot numbers. "4/22 (18%)" style
// values split into total (4) and accuracy (18%); "%" suffixes strip.
// Missing readings stay null (gaps, never zeros). Exported for tests.
export function parseStatRows(rows: { name?: unknown; home?: unknown; away?: unknown }[]): Record<string, { home: number | null; away: number | null }> {
  const byName = new Map<string, { home: unknown; away: unknown }>();
  for (const r of rows) {
    if (typeof r?.name === "string" && !byName.has(r.name)) byName.set(r.name, { home: r.home, away: r.away });
  }
  const f = (name: string, side: "home" | "away"): number | null => {
    const v = byName.get(name)?.[side];
    const n = typeof v === "number" ? v : Number.parseFloat(String(v ?? "").replace("%", "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  };
  const pctIn = (name: string, side: "home" | "away"): number | null => {
    const m = /([\d]+(?:[.,]\d+)?)\s*%/.exec(String(byName.get(name)?.[side] ?? ""));
    if (!m) return null;
    const n = Number.parseFloat(m[1].replace(",", "."));
    return Number.isFinite(n) ? n / 100 : null;
  };
  const frac = (name: string, side: "home" | "away"): { acc: number | null; tot: number | null } => {
    const m = /([\d]+(?:[.,]\d+)?)\s*\/\s*([\d]+(?:[.,]\d+)?)/.exec(String(byName.get(name)?.[side] ?? ""));
    if (!m) return { acc: null, tot: null };
    const acc = Number.parseFloat(m[1].replace(",", "."));
    const tot = Number.parseFloat(m[2].replace(",", "."));
    return {
      acc: Number.isFinite(acc) ? acc : null,
      tot: Number.isFinite(tot) ? tot : null,
    };
  };
  const out: Record<string, { home: number | null; away: number | null }> = {};
  for (const name of ["Remates", "Remates à baliza", "Cantos", "Posse de bola", "Faltas", "Defesas", "Cruzamentos", "Foras de jogo", "Grandes chances"]) {
    out[name] = { home: f(name, "home"), away: f(name, "away") };
  }
  // Accuracies: the parenthesised % when present, else accurate/total.
  const crossH = frac("Cruzamentos", "home");
  const crossA = frac("Cruzamentos", "away");
  out["% precisão de cruzamento"] = {
    home: pctIn("Cruzamentos", "home") ?? (crossH.acc !== null && crossH.tot ? crossH.acc / crossH.tot : null),
    away: pctIn("Cruzamentos", "away") ?? (crossA.acc !== null && crossA.tot ? crossA.acc / crossA.tot : null),
  };
  const passH = { acc: f("Passes certos", "home"), tot: f("Passes", "home") };
  const passA = { acc: f("Passes certos", "away"), tot: f("Passes", "away") };
  out["% precisão de passe"] = {
    home: passH.acc !== null && passH.tot ? passH.acc / passH.tot : null,
    away: passA.acc !== null && passA.tot ? passA.acc / passA.tot : null,
  };
  return out;
}

// Cumulative readings never go down (shots, corners, fouls...): when a new
// reading totals less than the previous one, the feed served a partial
// table (a single period instead of the game total) and the honest move is
// keeping the previous pair, not drawing a zigzag. Posse/precisão
// fluctuate, so they are left alone. Same for the xG pair. Exported for the
// pollers and tests.
const CUMULATIVE = [
  "Remates",
  "Remates à baliza",
  "Cantos",
  "Faltas",
  "Defesas",
  "Cruzamentos",
  "Foras de jogo",
  "Passes certos",
  "Passes",
];

type StatPair = { home: number | null; away: number | null };

export function saneEvo(
  prev: { stats: Record<string, StatPair>; xgH: number | null; xgA: number | null } | null,
  stats: Record<string, StatPair>,
  xgH: number | null,
  xgA: number | null
): { stats: Record<string, StatPair>; xgH: number | null; xgA: number | null } {
  if (!prev) return { stats, xgH, xgA };
  const out: Record<string, StatPair> = { ...stats };
  for (const k of CUMULATIVE) {
    const p = prev.stats[k];
    const n = stats[k];
    if (!p || !n) continue;
    const pok = p.home !== null || p.away !== null;
    const nok = n.home !== null || n.away !== null;
    if (pok && nok && (n.home ?? 0) + (n.away ?? 0) < (p.home ?? 0) + (p.away ?? 0)) {
      out[k] = { ...p };
    }
  }
  const pxok = prev.xgH !== null || prev.xgA !== null;
  const nxok = xgH !== null || xgA !== null;
  if (pxok && nxok && (xgH ?? 0) + (xgA ?? 0) < (prev.xgH ?? 0) + (prev.xgA ?? 0)) {
    return { stats: out, xgH: prev.xgH, xgA: prev.xgA };
  }
  return { stats: out, xgH, xgA };
}

type SeriesId =
  | "mais1" | "over25" | "btts" | "expG"
  | "shT" | "shH" | "shA" | "coT" | "coH" | "coA" | "xgT" | "xgH" | "xgA"
  | "possH" | "possA" | "passH" | "passA"
  | "crH" | "crA" | "crAcc" | "offT" | "sotH" | "sotA"
  | "foT" | "foH" | "foA" | "svT" | "svH" | "svA";

interface Series {
  id: SeriesId;
  label: string;
  cat: string;
  axis: "count" | "pct";
  color: string;
  dash?: string;
  width?: number;
  get: (s: EvoSnap, m: EvoModel) => number | null;
}

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

const pct1 = (p: number): string => `${(p * 100).toFixed(0)}%`;

function seriesDefs(homeName: string, awayName: string): Series[] {
  const stat = (name: string, side: "home" | "away") => (s: EvoSnap) => s.stats[name]?.[side] ?? null;
  const H = homeName || "Casa";
  const A = awayName || "Fora";
  return [
    { id: "mais1", label: "Mais 1 golo % (modelo)", cat: "Previsões", axis: "pct", color: "#fbbf24", width: 2.5, get: (s, m) => m.mais1 },
    { id: "over25", label: "Over 2,5 % (modelo)", cat: "Previsões", axis: "pct", color: "#fb923c", width: 2.5, get: (s, m) => m.over25 },
    { id: "btts", label: "BTTS % (modelo)", cat: "Previsões", axis: "pct", color: "#c084fc", width: 2.5, get: (s, m) => m.btts },
    { id: "expG", label: "Total de golos (previsão)", cat: "Previsões", axis: "count", color: "#fbbf24", width: 2, get: (s, m) => m.exp },
    { id: "shT", label: "Remates (total)", cat: "Remates", axis: "count", color: "#34d399", width: 2, get: (s) => add(s, "Remates") },
    { id: "shH", label: `Remates — ${H}`, cat: "Remates", axis: "count", color: "#34d399", get: (s) => stat("Remates", "home")(s) },
    { id: "shA", label: `Remates — ${A}`, cat: "Remates", axis: "count", color: "#38bdf8", dash: "5 3", get: (s) => stat("Remates", "away")(s) },
    { id: "coT", label: "Cantos (total)", cat: "Cantos", axis: "count", color: "#38bdf8", width: 2, get: (s) => add(s, "Cantos") },
    { id: "coH", label: `Cantos — ${H}`, cat: "Cantos", axis: "count", color: "#34d399", get: (s) => stat("Cantos", "home")(s) },
    { id: "coA", label: `Cantos — ${A}`, cat: "Cantos", axis: "count", color: "#38bdf8", dash: "5 3", get: (s) => stat("Cantos", "away")(s) },
    { id: "xgT", label: "xG (total)", cat: "xG", axis: "count", color: "#a3a3a3", width: 2, get: (s) => (s.xgH !== null || s.xgA !== null ? (s.xgH ?? 0) + (s.xgA ?? 0) : null) },
    { id: "xgH", label: `xG — ${H}`, cat: "xG", axis: "count", color: "#34d399", get: (s) => s.xgH },
    { id: "xgA", label: `xG — ${A}`, cat: "xG", axis: "count", color: "#38bdf8", dash: "5 3", get: (s) => s.xgA },
    { id: "possH", label: `Posse % — ${H}`, cat: "Posse/Passe", axis: "pct", color: "#34d399", get: (s) => num(s.stats["Posse de bola"]?.home) },
    { id: "possA", label: `Posse % — ${A}`, cat: "Posse/Passe", axis: "pct", color: "#38bdf8", dash: "5 3", get: (s) => num(s.stats["Posse de bola"]?.away) },
    { id: "passH", label: `% precisão de passe — ${H}`, cat: "Posse/Passe", axis: "pct", color: "#34d399", get: (s) => stat("% precisão de passe", "home")(s) },
    { id: "passA", label: `% precisão de passe — ${A}`, cat: "Posse/Passe", axis: "pct", color: "#38bdf8", dash: "5 3", get: (s) => stat("% precisão de passe", "away")(s) },
    { id: "crH", label: `Cruzamentos — ${H}`, cat: "Cruzamentos", axis: "count", color: "#34d399", get: (s) => stat("Cruzamentos", "home")(s) },
    { id: "crA", label: `Cruzamentos — ${A}`, cat: "Cruzamentos", axis: "count", color: "#38bdf8", dash: "5 3", get: (s) => stat("Cruzamentos", "away")(s) },
    { id: "crAcc", label: "% precisão de cruzamento", cat: "Cruzamentos", axis: "pct", color: "#fb923c", get: (s) => bothAcc(s) },
    { id: "offT", label: "Foras de jogo (total)", cat: "Outras", axis: "count", color: "#a3a3a3", get: (s) => add(s, "Foras de jogo") },
    { id: "foT", label: "Faltas (total)", cat: "Outras", axis: "count", color: "#78716c", width: 2, get: (s) => add(s, "Faltas") },
    { id: "foH", label: `Faltas — ${H}`, cat: "Outras", axis: "count", color: "#78716c", get: (s) => stat("Faltas", "home")(s) },
    { id: "foA", label: `Faltas — ${A}`, cat: "Outras", axis: "count", color: "#78716c", dash: "5 3", get: (s) => stat("Faltas", "away")(s) },
    { id: "svT", label: "Defesas (total)", cat: "Defesas", axis: "count", color: "#0d9488", width: 2, get: (s) => add(s, "Defesas") },
    { id: "svH", label: `Defesas — ${H}`, cat: "Defesas", axis: "count", color: "#0d9488", get: (s) => stat("Defesas", "home")(s) },
    { id: "svA", label: `Defesas — ${A}`, cat: "Defesas", axis: "count", color: "#0d9488", dash: "5 3", get: (s) => stat("Defesas", "away")(s) },
    {
      id: "sotH", label: `% remates à baliza — ${H}`, cat: "Remates", axis: "pct", color: "#34d399",
      get: (s) => {
        const t = stat("Remates", "home")(s);
        const o = stat("Remates à baliza", "home")(s);
        return t !== null && o !== null && t > 0 ? o / t : null;
      },
    },
    {
      id: "sotA", label: `% remates à baliza — ${A}`, cat: "Remates", axis: "pct", color: "#38bdf8", dash: "5 3",
      get: (s) => {
        const t = stat("Remates", "away")(s);
        const o = stat("Remates à baliza", "away")(s);
        return t !== null && o !== null && t > 0 ? o / t : null;
      },
    },
  ];

  function add(s: EvoSnap, name: string): number | null {
    const h = s.stats[name]?.home ?? null;
    const a = s.stats[name]?.away ?? null;
    return h !== null || a !== null ? (h ?? 0) + (a ?? 0) : null;
  }

  function bothAcc(s: EvoSnap): number | null {
    const h = s.stats["% precisão de cruzamento"]?.home ?? null;
    const a = s.stats["% precisão de cruzamento"]?.away ?? null;
    return h !== null || a !== null ? ((h ?? 0) + (a ?? 0)) / ((h !== null ? 1 : 0) + (a !== null ? 1 : 0)) : null;
  }
}

const ALL: SeriesId[] = [
  "mais1", "over25", "btts", "expG",
  "shT", "shH", "shA", "coT", "coH", "coA", "xgT", "xgH", "xgA",
  "possH", "possA", "passH", "passA", "crH", "crA", "crAcc", "offT",
  "foT", "foH", "foA", "svT", "svH", "svA",
  "sotH", "sotA",
];

interface NamedFilter {
  name: string;
  series: SeriesId[];
}

const LS_KEY = "apostas:evoFilters";
const DEFAULT_NAME = "Padrão (essencial)";
const ALL_NAME = "Mostrar tudo";
// The default view: model chances plus the three totals that tell the
// game's story. Everything else stays one click away ("Mostrar tudo" or a
// custom filter) instead of tangling the chart on open.
const ESSENTIAL: SeriesId[] = ["mais1", "over25", "btts", "xgT", "shT", "coT"];

// Goal markers from score changes between consecutive snapshots (side =
// whose total went up). Exported for tests.
export function goalMarkers(snaps: EvoSnap[]): { minute: number; home: boolean }[] {
  const goals: { minute: number; home: boolean }[] = [];
  for (let i = 1; i < snaps.length; i++) {
    if (snaps[i].hg > snaps[i - 1].hg) goals.push({ minute: snaps[i].minute, home: true });
    if (snaps[i].ag > snaps[i - 1].ag) goals.push({ minute: snaps[i].minute, home: false });
  }
  return goals;
}

function loadFilters(): { filters: NamedFilter[]; def: string } {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { filters: [], def: DEFAULT_NAME };
    const parsed = JSON.parse(raw) as { filters?: NamedFilter[]; def?: string };
    const filters = Array.isArray(parsed.filters)
      ? parsed.filters.filter((f) => typeof f?.name === "string" && Array.isArray(f.series))
      : [];
    return { filters, def: typeof parsed.def === "string" ? parsed.def : DEFAULT_NAME };
  } catch {
    return { filters: [], def: DEFAULT_NAME };
  }
}

const W = 640;
const H = 220;
const PADL = 34;
const PADR = 40;
const PADT = 24;
const PADB = 22;

export default function LiveEvolutionChart({
  snaps,
  modelAt,
  homeName,
  awayName,
  showBreak = false,
}: {
  snaps: EvoSnap[];
  modelAt: (s: EvoSnap) => EvoModel;
  homeName: string;
  awayName: string;
  // The break really started (halftime/finished out there): the INT line
  // marks the interval, not the 45' tick — first-half stoppage stays left
  // of it. Past-45 snapshots imply the break on their own.
  showBreak?: boolean;
}) {
  const defs = useMemo(() => seriesDefs(homeName, awayName), [homeName, awayName]);
  const byId = useMemo(() => new Map(defs.map((d) => [d.id, d])), [defs]);
  const [filter, setFilter] = useState<string>(DEFAULT_NAME);
  const [hidden, setHidden] = useState<Set<SeriesId>>(new Set());
  const [filters, setFilters] = useState<NamedFilter[]>([]);
  const [defName, setDefName] = useState<string>(DEFAULT_NAME);
  const [formOpen, setFormOpen] = useState(false);
  const [formName, setFormName] = useState("");
  const [formSet, setFormSet] = useState<Set<SeriesId>>(new Set(ALL));
  const [editing, setEditing] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const { filters: f, def } = loadFilters();
    setFilters(f);
    // Unknown stored default (e.g. the old "mostrar tudo" name): fall back
    // to the essential view instead of a blank select.
    const known = def === DEFAULT_NAME || def === ALL_NAME || f.some((x) => x.name === def);
    setDefName(known ? def : DEFAULT_NAME);
    setFilter(known ? def : DEFAULT_NAME);
  }, []);

  const persist = (f: NamedFilter[], d: string): void => {
    setFilters(f);
    setDefName(d);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ filters: f, def: d }));
    } catch {
      // Private mode: filters just don't persist.
    }
  };

  const models = useMemo(() => snaps.map((s) => modelAt(s)), [snaps, modelAt]);
  const base: SeriesId[] =
    filter === DEFAULT_NAME ? ESSENTIAL : filter === ALL_NAME ? ALL : (filters.find((f) => f.name === filter)?.series ?? ESSENTIAL);
  const visible = defs.filter((d) => base.includes(d.id) && !hidden.has(d.id));
  // Series with no readings at all in this game (feed gaps): dimmed in the
  // legend so the eye skips them, chart untouched.
  const hasData = useMemo(() => {
    const set = new Set<SeriesId>();
    defs.forEach((d) => {
      for (let i = 0; i < snaps.length; i++) {
        if (d.get(snaps[i], models[i]) !== null) {
          set.add(d.id);
          break;
        }
      }
    });
    return set;
  }, [defs, snaps, models]);
  const xMax = Math.max(90, ...snaps.map((s) => s.minute));
  const x = (minute: number): number => PADL + (minute / xMax) * (W - PADL - PADR);
  const countMax = Math.max(
    1,
    ...visible
      .filter((d) => d.axis === "count")
      .flatMap((d) => snaps.map((s, i) => d.get(s, models[i]) ?? 0))
  );
  const yCount = (v: number): number => PADT + (1 - Math.min(1, v / (Math.ceil(countMax) || 1))) * (H - PADT - PADB);
  const yPct = (v: number): number => PADT + (1 - Math.min(1, Math.max(0, v))) * (H - PADT - PADB);

  // Goal markers: snapshots where a side's total went up.
  const goals = goalMarkers(snaps);
  // Half a goal marker belongs to (for the stoppage clamp): the snapshot
  // at its minute, if any.
  const halfAt = (m: number): 1 | 2 | null => snaps.find((s) => s.minute === m)?.half ?? null;
  // The break line only draws once the interval really starts out there
  // (or the game already went past it): no floating INT over first-half
  // play, stoppage included.
  const showInt = showBreak || snaps.some((s) => s.minute > 45);

  const pathFor = (d: Series): string => {
    // Contiguous segments (gaps stay gaps), each drawn smooth (Catmull-Rom).
    const pts: { x: number; y: number }[] = [];
    const segs: string[] = [];
    const flush = (): void => {
      if (pts.length === 1) segs.push(`M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`);
      else if (pts.length === 2) segs.push(`M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)} L${pts[1].x.toFixed(1)},${pts[1].y.toFixed(1)}`);
      else if (pts.length > 2) {
        let s = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[Math.max(0, i - 1)];
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const p3 = pts[Math.min(pts.length - 1, i + 2)];
          const c1x = p1.x + (p2.x - p0.x) / 6;
          const c1y = p1.y + (p2.y - p0.y) / 6;
          const c2x = p2.x - (p3.x - p1.x) / 6;
          const c2y = p2.y - (p3.y - p1.y) / 6;
          s += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
        }
        segs.push(s);
      }
      pts.length = 0;
    };
    snaps.forEach((s, i) => {
      const v = d.get(s, models[i]);
      if (v === null || !Number.isFinite(v)) {
        flush();
        return;
      }
      pts.push({ x: x(plotMinute(s)), y: d.axis === "count" ? yCount(v) : yPct(v) });
    });
    flush();
    return segs.join(" ");
  };

  const onMove = (e: React.MouseEvent<SVGSVGElement>): void => {
    const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bestDist = Infinity;
    snaps.forEach((s, i) => {
      const dist = Math.abs(x(plotMinute(s)) - px);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    setHover(best);
  };

  const hov = hover !== null ? snaps[hover] : null;
  const hovModel = hover !== null ? models[hover] : null;
  const cats = [...new Set(defs.map((d) => d.cat))];

  const toggleForm = (id: SeriesId): void =>
    setFormSet((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const saveForm = (): void => {
    const name = formName.trim().slice(0, 30);
    if (!name || formSet.size === 0) return;
    const entry = { name, series: [...formSet] as SeriesId[] };
    const next = editing && editing !== name ? filters.filter((f) => f.name !== editing) : filters.filter((f) => f.name !== name);
    next.push(entry);
    persist(next, defName);
    setFilter(name);
    setHidden(new Set());
    setFormOpen(false);
    setFormName("");
    setEditing(null);
  };

  return (
    <div className="glass p-4">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-neutral-300">Evolução ao vivo</h3>
        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setHidden(new Set());
          }}
          title="Filtro de legenda"
          className="max-w-56 truncate rounded-lg border border-white/[0.09] bg-white/[0.03] px-2 py-1.5 text-xs text-neutral-200 outline-none"
        >
          <option value={DEFAULT_NAME}>{DEFAULT_NAME}</option>
          <option value={ALL_NAME}>{ALL_NAME}</option>
          {filters.map((f) => (
            <option key={f.name} value={f.name}>
              {f.name}
              {f.name === defName ? " ★" : ""}
            </option>
          ))}
        </select>
      </div>
      <p className="mb-2 text-[11px] text-neutral-500">
        Um ponto por leitura (1/min): o que o jogo mostrava e o que o modelo dizia. Eixo esquerdo: quantidades
        (remates, cantos, xG); direito: % do modelo; baixo: minutos. O início é reconstruído
        (remates, golos e modelo); posse e cantos só contam da tua entrada.
      </p>
      <div>
        <div className="relative">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full"
              role="img"
              aria-label="Evolução ao vivo"
              onMouseMove={onMove}
              onMouseLeave={() => setHover(null)}
              onClick={onMove}
            >
              {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                <line
                  key={f}
                  x1={PADL}
                  x2={W - PADR}
                  y1={PADT + f * (H - PADT - PADB)}
                  y2={PADT + f * (H - PADT - PADB)}
                  stroke={CHART.grid}
                  strokeWidth="1"
                />
              ))}
              <text x={PADL} y={13} fontSize="10" fill={CHART.axis}>
                Quantidade
              </text>
              <text x={W - PADR} y={13} textAnchor="end" fontSize="10" fill={CHART.axis}>
                % modelo
              </text>
              <text x={PADL - 6} y={H - 8} textAnchor="end" fontSize="10" fill={CHART.axis}>
                min
              </text>
              {showInt && (
                <>
                  <line x1={x(45)} x2={x(45)} y1={PADT} y2={H - PADB} stroke={CHART.ref} strokeWidth="1" strokeDasharray="3 3" />
                  <text x={x(45)} y={yPct(0) - 14} textAnchor="middle" fontSize="10" fill={CHART.axis}>
                    INT
                  </text>
                </>
              )}
              {[0, 15, 30, 45, 60, 75, 90].map(
                (t) =>
                  t <= xMax && (
                    <text key={t} x={x(t)} y={H - 8} textAnchor="middle" fontSize="10" fill={CHART.axis}>
                      {t}
                    </text>
                  )
              )}
              {[0, 25, 50, 75, 100].map((q) => (
                <text key={q} x={W - PADR + 4} y={yPct(q / 100) + 3} fontSize="10" fill={CHART.axis}>
                  {q}
                </text>
              ))}
              {[0, 0.5, 1].map((f) => {
                const v = Math.max(1, Math.round(countMax * f));
                return (
                  <text key={f} x={PADL - 4} y={yCount(v) + 3} textAnchor="end" fontSize="10" fill={CHART.axis}>
                    {v}
                  </text>
                );
              })}
              {goals.map((gl, i) => (
                <line
                  key={i}
                  x1={x(plotMinute({ minute: gl.minute, half: halfAt(gl.minute) }))}
                  x2={x(plotMinute({ minute: gl.minute, half: halfAt(gl.minute) }))}
                  y1={PADT}
                  y2={H - PADB}
                  stroke={gl.home ? "#34d399" : "#38bdf8"}
                  strokeWidth="1"
                  strokeDasharray="2 3"
                  opacity="0.3"
                />
              ))}
              {visible.map((d) => (
                <path
                  key={d.id}
                  d={pathFor(d)}
                  fill="none"
                  stroke={d.color}
                  strokeWidth={d.width ?? 1.25}
                  strokeDasharray={d.dash ?? undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
              {hov && (
                <line x1={x(plotMinute(hov))} x2={x(plotMinute(hov))} y1={PADT} y2={H - PADB} stroke={CHART.cursor} strokeWidth="1" />
              )}
            </svg>
            {hov && hovModel && (
              <div
                className="pointer-events-none absolute z-10 min-w-40 max-w-60 rounded-lg border border-white/[0.09] bg-white/[0.03]/95 px-3 py-2 text-xs shadow-xl"
                style={{ left: `${Math.min(70, (x(plotMinute(hov)) / W) * 100)}%`, top: "4%" }}
              >
                <p className="font-semibold text-neutral-100">
                  {hov.minute}&apos; · {hov.hg}–{hov.ag}
                </p>
                {visible
                  .map((d) => ({ d, v: d.get(hov, hovModel) }))
                  .filter((r): r is { d: Series; v: number } => r.v !== null)
                  .slice(0, 7)
                  .map(({ d, v }) => (
                    <p key={d.id} className="truncate text-[11px] text-neutral-300">
                      <span style={{ color: d.color }}>●</span> {d.label}:{" "}
                      {d.axis === "pct" ? pct1(v) : v.toFixed(2).replace(".", ",")}
                    </p>
                  ))}
                {visible.filter((d) => d.get(hov, hovModel) !== null).length > 7 && (
                  <p className="text-[10px] text-neutral-500">
                    +{visible.filter((d) => d.get(hov, hovModel) !== null).length - 7} mais…
                  </p>
                )}
                {goals.some((gl) => gl.minute === hov.minute) && (
                  <p className="text-[11px] text-neutral-200">
                    <Icon name="ball" className="mr-1 inline-block h-3.5 w-3.5 align-[-0.15em]" />Golo — {goals.find((gl) => gl.minute === hov.minute)?.home ? homeName : awayName}, ~{hov.minute}&apos;
                  </p>
                )}
              </div>
            )}
          </div>
          {goals.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {goals.map((gl, i) => (
                <span key={i} className="rounded-full border border-white/[0.07] bg-white/[0.03] px-2 py-0.5 text-[11px] text-neutral-300">
                  <Icon name="ball" className="mr-1 inline-block h-3.5 w-3.5 align-[-0.15em]" />{gl.minute}&apos; ({gl.home ? homeName : awayName})
                </span>
              ))}
            </div>
          )}
        </div>
        <div>
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Séries</p>
          <div className="flex flex-wrap gap-1.5">
            {defs
              .filter((d) => base.includes(d.id))
              .map((d) => {
                const off = hidden.has(d.id);
                const empty = !hasData.has(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() =>
                      setHidden((prev) => {
                        const next = new Set(prev);
                        if (next.has(d.id)) next.delete(d.id);
                        else next.add(d.id);
                        return next;
                      })
                    }
                    title={off ? "Mostrar série" : empty ? "Sem leituras neste jogo" : "Esconder série (não mexe no filtro)"}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition ${
                      off ? "border-white/[0.07] text-neutral-600" : "border-white/[0.09] text-neutral-300"
                    }`}
                  >
                    <svg width="18" height="8" aria-hidden className="shrink-0">
                      <line x1="0" x2="18" y1="4" y2="4" stroke={off || empty ? "#52525b" : d.color} strokeWidth={d.width ?? 1.25} strokeDasharray={d.dash ?? undefined} strokeLinecap="round" />
                    </svg>
                    {d.label}
                    {empty && <span className="text-neutral-700">· sem dados</span>}
                  </button>
                );
              })}
          </div>
        </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-xs font-medium text-neutral-400 hover:text-neutral-200">
          Filtros de legenda
        </summary>
        <div className="mt-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-3 py-2 text-xs">
            <span className="text-neutral-200">
              {DEFAULT_NAME} <span className="ml-1 rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-400">Padrão</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setFilter(DEFAULT_NAME);
                setHidden(new Set());
              }}
              className="text-neutral-400 hover:text-neutral-200"
            >
              Usar
            </button>
          </div>
          {filters.map((f) => (
            <div key={f.name} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-3 py-2 text-xs">
              <span className="min-w-0 flex-1 truncate text-neutral-200">
                {f.name}
                {f.name === defName && <span className="ml-1 text-neutral-500">★</span>}
                <span className="block truncate text-[10px] text-neutral-500">
                  {f.series.map((id) => byId.get(id)?.label ?? id).join(" · ")}
                </span>
              </span>
              <span className="flex shrink-0 gap-2">
                <button type="button" onClick={() => { setFilter(f.name); setHidden(new Set()); }} className="text-neutral-400 hover:text-neutral-200">
                  Usar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(f.name);
                    setFormName(f.name);
                    setFormSet(new Set(f.series));
                    setFormOpen(true);
                  }}
                  className="text-neutral-400 hover:text-neutral-200"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = [...f.series] as SeriesId[];
                    persist([...filters.filter((x) => x.name !== f.name), { name: `${f.name} (cópia)`, series: next }], defName);
                  }}
                  className="text-neutral-400 hover:text-neutral-200"
                >
                  Duplicar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (defName === f.name) return;
                    if (!confirm(`Apagar o filtro "${f.name}"?`)) return;
                    persist(
                      filters.filter((x) => x.name !== f.name),
                      defName
                    );
                    if (filter === f.name) setFilter(DEFAULT_NAME);
                  }}
                  title={defName === f.name ? "O padrão não se apaga: escolhe outro padrão primeiro" : "Apagar com confirmação"}
                  className="text-neutral-400 hover:text-red-300"
                >
                  Apagar
                </button>
                {defName !== f.name && (
                  <button
                    type="button"
                    onClick={() => persist(filters, f.name)}
                    className="text-neutral-400 hover:text-neutral-200"
                  >
                    Padrão
                  </button>
                )}
              </span>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setFormName("");
              setFormSet(new Set(ALL));
              setFormOpen(true);
            }}
            className="btn-glow px-3 py-1.5 text-xs"
          >
            + Novo filtro
          </button>
          {formOpen && (
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-3">
              <input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Nome do filtro…"
                maxLength={30}
                className="mb-2 w-full rounded-lg border border-white/[0.09] bg-white/[0.04] px-2 py-1.5 text-xs text-neutral-100 outline-none placeholder:text-neutral-600 focus:border-emerald-500"
              />
              {cats.map((cat) => (
                <div key={cat} className="mb-1.5">
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">{cat}</p>
                  <div className="flex flex-wrap gap-1">
                    {defs
                      .filter((d) => d.cat === cat)
                      .map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => toggleForm(d.id)}
                          className={`rounded-full border px-2 py-0.5 text-[11px] transition ${
                            formSet.has(d.id)
                              ? "border-emerald-400/60 bg-gradient-to-b from-emerald-400/25 to-emerald-500/10 text-emerald-200 shadow-[0_0_18px_-4px_rgba(52,211,153,0.6)]"
                              : "border-white/[0.07] text-neutral-500"
                          }`}
                        >
                          {d.label}
                        </button>
                      ))}
                  </div>
                </div>
              ))}
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => setFormSet(new Set(ALL))} className="text-xs text-neutral-400 hover:text-neutral-200">
                  Selecionar tudo
                </button>
                <button type="button" onClick={() => setFormSet(new Set())} className="text-xs text-neutral-400 hover:text-neutral-200">
                  Limpar
                </button>
                <span className="flex-1" />
                <button type="button" onClick={() => setFormOpen(false)} className="text-xs text-neutral-400 hover:text-neutral-200">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={saveForm}
                  disabled={formName.trim() === "" || formSet.size === 0}
                  className="btn-glow px-3 py-1 text-xs disabled:opacity-50"
                >
                  Guardar
                </button>
              </div>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
