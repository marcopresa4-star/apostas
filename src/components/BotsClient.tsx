"use client";

import Icon from "@/components/Icon";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Bot } from "@/lib/bots";
import { clearAlertsAction, createTestBotAction, deleteBotAction, toggleBotAction } from "@/app/(app)/bots/actions";
import BotForm from "@/components/BotForm";
import BotFigure from "@/components/BotFigure";

export interface BotRow extends Bot {
  created_at: string;
}

export interface AlertRow {
  id: string;
  bot_id: string;
  market: string;
  text: string;
  minute: number;
  home: string;
  away: string;
  hg: number;
  ag: number;
  hit: boolean | null;
  created_at: string;
}

interface Fired extends AlertRow {
  bot_name: string;
  silent: boolean;
}

interface DiagRow {
  eventId: number;
  home: string;
  away: string;
  minute: number;
  hg: number;
  ag: number;
  fail: string;
}

// Shows the automatic watcher's heartbeat (last pass + games seen),
// refreshing every few seconds. Stale = no open tab is watching.
function WatchHeartbeat() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);
  let at: number | null = null;
  let games: number | null = null;
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem("apostas:bots-watch") : null;
    if (raw) {
      const p = JSON.parse(raw) as { at?: unknown; games?: unknown };
      if (typeof p.at === "number") at = p.at;
      if (typeof p.games === "number") games = p.games;
    }
  } catch {
    // No heartbeat yet.
  }
  if (now === null || at === null) return null;
  const secs = Math.max(0, Math.round((now - at) / 1000));
  const stale = secs > 180;
  const age = secs < 10 ? "agora mesmo" : secs < 60 ? `há ${secs}s` : `há ${Math.floor(secs / 60)}min`;
  return (
    <span className={`text-xs ${stale ? "text-amber-300" : "text-neutral-500"}`}>
      Passagem automática {age}
      {games !== null && ` · ${games} jogo${games === 1 ? "" : "s"} vistos`}
      {stale && " — sem separador a vigiar?"}
    </span>
  );
}

// Absolute birth time plus, after mount, the age ("há 1h05m"): the list is
// history, and the age makes staleness obvious at a glance. Absolute first
// so server and hydration renders match.
function AlertTime({ iso }: { iso: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const abs = `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${iso.slice(11, 16)}`;
  if (now === null) return <>{abs}</>;
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  const rel = mins < 1 ? "agora" : mins < 60 ? `há ${mins} min` : `há ${Math.floor(mins / 60)}h${mins % 60 !== 0 ? `${mins % 60}m` : ""}`;
  return (
    <>
      {abs} · {rel}
    </>
  );
}

// Polls the server check while watching: fired alerts arrive here, the
// browser notifies (unless the bot is silent), and the list grows. Nothing
// runs with this page closed — stated on the page, not hidden.
export default function BotsClient({
  bots,
  alerts,
  alertStats,
  leagues,
}: {
  bots: BotRow[];
  alerts: AlertRow[];
  alertStats: Record<string, { total: number; hits: number; reds: number; pending: number }>;
  leagues: { code: string; label: string }[];
}) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BotRow | null>(null);
  const [extra, setExtra] = useState<Fired[]>([]);
  const [checking, setChecking] = useState(false);
  const [offline, setOffline] = useState(false);
  // The scraper is up but SofaScore refuses it (Cloudflare): different advice
  // from "ligar o scraper".
  const [blocked, setBlocked] = useState(false);
  const [lastCheck, setLastCheck] = useState<string | null>(null);
  const [passing, setPassing] = useState<Record<string, { checked: number; passing: number }>>({});
  const [diag, setDiag] = useState<Record<string, DiagRow[]>>({});
  const [sort, setSort] = useState("padrao");
  // Alerts panel filter: which bots' alerts are shown ("all" or one bot id).
  const [botFilter, setBotFilter] = useState("all");
  // "denied" until mounted: Notification only exists in the browser, and
  // reading it during hydration would mismatch the server render for users
  // who already granted permission.
  const [perm, setPerm] = useState<string>("denied");
  useEffect(() => {
    if (typeof Notification !== "undefined") setPerm(Notification.permission);
  }, []);
  const seen = useRef<Set<string>>(new Set());
  // The global watcher (layout) polls on every page; this button is only the
  // manual trigger. No auto-poll here, or every check would run twice.

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/bots/check", { method: "POST", cache: "no-store" });
      if (!res.ok) {
        const why = (await res.json().catch(() => null)) as { error?: unknown } | null;
        setBlocked(why?.error === "scraper-blocked");
        setOffline(true);
        return;
      }
      setOffline(false);
      setBlocked(false);
      const body = (await res.json()) as { fired?: Fired[]; stats?: Record<string, { checked: number; passing: number }>; diag?: Record<string, DiagRow[]> };
      if (body.stats) setPassing(body.stats);
      if (body.diag) setDiag(body.diag);
      const fresh = (body.fired ?? []).filter((f) => !seen.current.has(f.id));
      for (const f of fresh) seen.current.add(f.id);
      if (fresh.length > 0) {
        setExtra((prev) => [...fresh, ...prev].slice(0, 40));
        for (const f of fresh) {
          if (!f.silent && perm === "granted") {
            try {
              new Notification(f.text);
            } catch {
              // Permission revoked mid-session: the list keeps the alert.
            }
          }
          // Same in-site toast as the global watcher (bottom-right, every page).
          if (!f.silent) {
            try {
              window.dispatchEvent(new CustomEvent("apostas:bot-alert", { detail: { ...f, link: "/bots", sticky: true } }));
            } catch {
              // No listeners: the list keeps the alert.
            }
          }
        }
        router.refresh();
      }
      setLastCheck(new Date().toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }));
    } catch {
      setOffline(true);
    } finally {
      setChecking(false);
    }
  }, [perm, router]);

  useEffect(() => {
    // Seed the seen set so a fresh page load does not re-notify old alerts.
    for (const a of alerts) seen.current.add(a.id);
  }, [alerts]);

  useEffect(() => {
    // Alerts the global watcher found while we watch: refresh the list live
    // (the toast is handled by BotToasts in the layout).
    const onAlert = (): void => {
      router.refresh();
    };
    // Same-tab broadcast.
    window.addEventListener("apostas:bot-alert", onAlert);
    // Another tab found alerts (window events never cross tabs, storage does).
    const onStorage = (e: StorageEvent): void => {
      if (e.key === "apostas:bots-ping") router.refresh();
    };
    window.addEventListener("storage", onStorage);
    // Coming back to the tab: catch up without a manual refresh.
    const onVisible = (): void => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("apostas:bot-alert", onAlert);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);

  const askPerm = async () => {
    try {
      const r = await Notification.requestPermission();
      setPerm(r);
    } catch {
      setPerm("denied");
    }
  };

  const all = [...extra, ...alerts].filter((a, i, arr) => arr.findIndex((x) => x.id === a.id) === i).slice(0, 40);
  const shown = botFilter === "all" ? all : all.filter((a) => a.bot_id === botFilter);
  // Bot names come from the bots list; late-fired rows carry theirs too (the
  // toast event may name a bot that no longer exists — still label it).
  const botName = (id: string): string => {
    const b = bots.find((x) => x.id === id);
    if (b) return b.name;
    const fired = extra.find((x) => x.bot_id === id);
    return fired && "bot_name" in fired ? (fired as { bot_name?: string }).bot_name ?? "" : "";
  };
  // Full-history totals per bot come from the server (page.tsx) and grow
  // live as fired alerts land: merge the session's extras on top.
  const statOf = (id: string): { total: number; hits: number; reds: number; pending: number } => {
    const base = { ...(alertStats[id] ?? { total: 0, hits: 0, reds: 0, pending: 0 }) };
    for (const e of extra) {
      if (e.bot_id !== id) continue;
      if (all.some((a) => a.id === e.id)) continue; // already counted (persisted + refetch)
      base.total++;
      if (e.hit === true) base.hits++;
      else if (e.hit === false) base.reds++;
      else base.pending++;
    }
    return base;
  };
  const ordered = [...bots].sort((a, b) => {
    if (sort === "alertas") return statOf(b.id).total - statOf(a.id).total;
    return 0;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          className="btn-glow px-4 py-2 text-sm"
        >
          + Novo bot
        </button>
        <button
          type="button"
          onClick={check}
          disabled={checking}
          className="btn-soft rounded-lg border border-white/[0.09] px-4 py-2 text-sm text-neutral-300 transition hover:border-white/[0.18] disabled:opacity-50"
        >
          {checking ? "A verificar…" : "Verificar agora"}
        </button>
        <button
          type="button"
          title="Cria um bot que dispara em qualquer jogo ao vivo (sem condições): para confirmar que os alertas chegam. Apaga-o depois do teste."
          onClick={async () => {
            const existing = bots.find((b) => b.name === "🔔 Teste de alertas");
            if (existing) {
              if (!existing.enabled) await toggleBotAction(existing.id, true);
            } else {
              await createTestBotAction();
            }
            router.refresh();
          }}
          className="rounded-lg border border-dashed border-neutral-600 px-4 py-2 text-sm text-neutral-400 transition hover:border-emerald-500 hover:text-neutral-200"
        >
          <Icon name="bell" className="mr-1 inline-block h-3.5 w-3.5 align-[-0.15em]" />Bot de teste
        </button>
        <button
          type="button"
          title="Mostra um toast de exemplo no canto inferior direito (só testa o canto, não cria alerta)."
          onClick={() => {
            try {
              window.dispatchEvent(
                new CustomEvent("apostas:bot-alert", {
                  detail: { id: `demo-${Date.now()}`, bot_name: "Demonstração", text: "Isto é um teste — o canto funciona." },
                })
              );
            } catch {
              // Sem ouvintes: nada a fazer.
            }
          }}
          className="text-xs text-neutral-500 underline-offset-2 hover:text-neutral-300 hover:underline"
        >
          testar canto
        </button>
        {perm !== "granted" && (
          <button
            type="button"
            onClick={askPerm}
            className="btn-soft rounded-lg border border-white/[0.09] px-4 py-2 text-sm text-neutral-300 transition hover:border-white/[0.18]"
          >
            Ativar notificações
          </button>
        )}
        <span className="text-xs text-neutral-500">
          {blocked
            ? "SofaScore a recusar leituras — resolve o desafio na janela do scraper."
            : offline
              ? "Scraper desligado."
              : lastCheck
                ? `Última verificação ${lastCheck}.`
                : "Por verificar."}{" "}
          {bots.some((b) => b.enabled)
            ? "Vigilância ativa em todas as páginas."
            : "Sem bots ativos: nada a vigiar."}{" "}
          {perm === "granted" ? "Notificações ligadas." : "Notificações desligadas (só a lista)."}
        </span>
        <WatchHeartbeat />
      </div>

      <div className="glass p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-neutral-200">
            Os teus bots · {bots.filter((b) => b.enabled).length} ativos
          </h2>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="rounded-lg border border-white/[0.09] bg-white/[0.03] px-2 py-1.5 text-xs text-neutral-300 outline-none"
          >
            <option value="padrao">Ordenar: padrão</option>
            <option value="alertas">Ordenar: mais alertas</option>
          </select>
        </div>
        {ordered.length === 0 ? (
          <div className="py-8 text-center">
            <span className="flex justify-center">
              <BotFigure market="mais1" on={false} size={96} />
            </span>
            <p className="mt-2 text-sm font-medium text-neutral-300">Sem bots criados</p>
            <p className="text-xs text-neutral-500">Clica em “Novo bot” para criar o teu primeiro bot.</p>
          </div>
        ) : (
          <div className="bot-grid">
            {ordered.map((b) => {
              const st = statOf(b.id);
              const done = st.hits + st.reds;
              const rate = done > 0 ? `${Math.round((st.hits / done) * 100)}%` : null;
              const pass = passing[b.id];
              const rows = diag[b.id] ?? [];
              return (
                <div key={b.id} data-on={b.enabled} className="card-row px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <BotFigure market={b.market} on={b.enabled} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-neutral-100">
                        {!b.enabled && <span className="mr-1.5 text-[10px] font-semibold uppercase text-neutral-500">Desligado</span>}
                        {b.name}
                        {b.silent && <span className="ml-2 text-[11px] font-normal text-neutral-500">silencioso</span>}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-md bg-emerald-500/12 px-1.5 py-0.5 font-semibold text-emerald-300" title="Alertas que acertaram">
                          ✓ {st.hits}
                        </span>
                        <span className="rounded-md bg-red-500/12 px-1.5 py-0.5 font-semibold text-red-300" title="Alertas que falharam">
                          ✗ {st.reds}
                        </span>
                        {st.pending > 0 && (
                          <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 font-semibold text-neutral-400" title="Ainda sem resultado (jogo a decorrer)">
                            ⏳ {st.pending}
                          </span>
                        )}
                        <span className="text-neutral-400">
                          {st.total} alertas{rate !== null && ` · taxa ${rate}`}
                        </span>
                        {pass !== undefined && <span className="text-neutral-500">· {pass.passing}/{pass.checked} jogos cumprem agora</span>}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(b);
                        setFormOpen(true);
                      }}
                      className="btn-soft rounded-lg border border-white/[0.09] px-3 py-1.5 text-xs text-neutral-300 hover:border-white/[0.18]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleBotAction(b.id, !b.enabled)}
                      className="btn-soft rounded-lg border border-white/[0.09] px-3 py-1.5 text-xs text-neutral-300 hover:border-white/[0.18]"
                    >
                      {b.enabled ? "Pausar" : "Ativar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`Apagar "${b.name}" e os seus alertas?`)) deleteBotAction(b.id);
                      }}
                      className="rounded-lg border border-white/[0.09] px-3 py-1.5 text-xs text-red-300 hover:border-red-800"
                    >
                      Apagar
                    </button>
                    </div>
                  </div>
                  {rows.length > 0 && (
                    <details className="mt-2 border-t border-white/[0.07] pt-2">
                      <summary className="cursor-pointer text-[11px] font-medium text-neutral-400 hover:text-neutral-200">
                        Ver jogos ({rows.length}) — porque cumprem ou não
                      </summary>
                      <div className="mt-1.5 space-y-1">
                        {rows.map((r) => (
                          <p key={`${r.eventId}`} className="truncate text-[11px] text-neutral-400">
                            <span className="text-neutral-200">
                              {r.home} vs {r.away} · {r.minute}&apos; · {r.hg}–{r.ag}
                            </span>{" "}
                            — {r.fail === "" ? <span className="font-semibold text-emerald-400">cumpre ✓</span> : r.fail}
                          </p>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="glass p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-neutral-200">
            Alertas dos bots · {botFilter === "all" ? all.length : shown.length}
          </h2>
          <span className="flex items-center gap-2">
            <select
              value={botFilter}
              onChange={(e) => setBotFilter(e.target.value)}
              className="rounded-lg border border-white/[0.09] bg-white/[0.03] px-2 py-1.5 text-xs text-neutral-300 outline-none"
              title="Escolhe de que bots ver os alertas"
            >
              <option value="all">Todos os bots</option>
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  Só {b.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                if (all.length > 0 && confirm("Limpar todos os alertas?")) clearAlertsAction();
              }}
              className="btn-soft rounded-lg border border-white/[0.09] px-3 py-1.5 text-xs text-neutral-300 hover:border-white/[0.18]"
            >
              Limpar
            </button>
          </span>
        </div>
        {all.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-6 text-xs text-neutral-500">
            <BotFigure market="home" size={64} />
            <p>Os alertas dos bots aparecem aqui.</p>
          </div>
        ) : shown.length === 0 ? (
          <p className="py-6 text-center text-xs text-neutral-500">Sem alertas deste bot — vê «Todos os bots».</p>
        ) : (
          <div className="space-y-1.5 text-sm">
            {shown.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-3 py-2">
                <BotFigure market={a.market as Bot["market"]} size={34} />
                <p className="min-w-0 flex-1 truncate text-neutral-200">
                  <span className={a.hit === true ? "font-bold text-emerald-400" : a.hit === false ? "font-bold text-red-400" : "text-neutral-500"}>
                    {a.hit === true ? "✓ " : a.hit === false ? "✗ " : ""}
                  </span>
                  {botFilter === "all" && botName(a.bot_id) && (
                    <span className="mr-1.5 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-neutral-300">
                      {botName(a.bot_id)}
                    </span>
                  )}
                  {a.text}
                </p>
                <span className="shrink-0 text-[11px] text-neutral-500">
                  <AlertTime iso={a.created_at} />
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {formOpen && (
        <BotForm
          leagues={leagues}
          initial={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
