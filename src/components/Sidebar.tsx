"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { signOut } from "@/app/(app)/actions";
import Icon from "@/components/Icon";
import Logo from "@/components/Logo";
import { useHtmlAttr } from "@/components/ui";
import { NAV_GROUPS } from "@/lib/nav";
import { toggleClub, toggleTheme } from "@/lib/prefs";

// Every link is a leaf (no sub-routes), so an exact match is enough and avoids
// lighting "/estatisticas" on its sibling pages.
const isActive = (pathname: string, href: string) => pathname === href;

// Folded sidebar groups, remembered between visits.
const CLOSED_KEY = "apostas:nav-closed";
const CLOSED_EVENT = "apostas:nav-closed";
let closedFallback = "[]";
const readClosed = (): string => {
  try {
    return window.localStorage.getItem(CLOSED_KEY) ?? closedFallback;
  } catch {
    return closedFallback;
  }
};
const writeClosed = (value: string): void => {
  closedFallback = value;
  try {
    window.localStorage.setItem(CLOSED_KEY, value);
  } catch {
    // Private mode: kept only until reload.
  }
  window.dispatchEvent(new Event(CLOSED_EVENT));
};
const subscribeClosed = (cb: () => void) => {
  window.addEventListener(CLOSED_EVENT, cb);
  return () => window.removeEventListener(CLOSED_EVENT, cb);
};
const parseClosed = (raw: string): string[] => {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export default function Sidebar({
  userEmail,
  isAdmin,
}: {
  userEmail: string | null;
  isAdmin: boolean;
}) {
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const theme = useHtmlAttr("theme");
  const closed = parseClosed(useSyncExternalStore(subscribeClosed, readClosed, () => "[]"));
  const toggleGroup = (title: string): void => {
    writeClosed(JSON.stringify(closed.includes(title) ? closed.filter((t) => t !== title) : [...closed, title]));
  };
  // Embedded panels (Vista Dinâmica iframes) drop the whole chrome: the
  // top-level tab owns navigation and the session. Server snapshot is false so
  // hydration matches.
  const embed = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return new URLSearchParams(window.location.search).get("embed") === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );
  useEffect(() => {
    if (embed) document.documentElement.dataset.embed = "1";
  }, [embed]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setDrawer(false);
    };
    const open = (): void => setDrawer(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("apostas:drawer", open);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("apostas:drawer", open);
    };
  }, []);

  if (!isAdmin || embed) return null;

  const light = theme === "light";
  const next = light ? { label: "Escuro", icon: "moon" as const } : { label: "Claro", icon: "sun" as const };
  const current = NAV_GROUPS.find((g) => g.items.some((it) => isActive(pathname, it.href))) ?? NAV_GROUPS[0];

  return (
    <>
      <header className="club-head">
        <div className="club-bar">
          <button type="button" aria-label="Abrir menu" aria-expanded={drawer} onClick={() => setDrawer(true)} className="club-btn lg:hidden">
            <Icon name="menu" className="h-4 w-4" />
          </button>
          <Link href="/" className="flex items-center gap-2">
            <Logo className="h-8 w-8" />
            <span className="club-name">Touchline</span>
          </Link>
          <nav aria-label="Áreas" className="club-nav hidden lg:flex">
            {NAV_GROUPS.map((g) => (
              <div key={g.title} className="club-item">
                <Link href={g.items[0].href} data-active={g === current} onClick={(e) => e.currentTarget.blur()}>
                  {g.title}
                </Link>
                <div className="club-menu">
                  {g.items.map((it) => (
                    <Link
                      key={it.href}
                      href={it.href}
                      aria-current={isActive(pathname, it.href) ? "page" : undefined}
                      onClick={(e) => e.currentTarget.blur()}
                    >
                      <Icon name={it.icon} className="h-4 w-4 shrink-0" />
                      {it.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </nav>
          {/* mr-14 leaves room for the assistant button. */}
          <div className="ml-auto mr-14 flex items-center gap-2">
            <button type="button" onClick={() => window.dispatchEvent(new Event("apostas:palette"))} title="Pesquisar (Ctrl/⌘ K)" className="club-btn">
              <Icon name="search" className="h-4 w-4" />
              <span className="hidden xl:inline">Pesquisar</span>
            </button>
            <button type="button" onClick={toggleClub} title="Tema clube inglês" className="club-btn hidden sm:inline-flex">
              Clube
            </button>
            <button type="button" onClick={toggleTheme} title={`Mudar para tema ${next.label.toLowerCase()}`} className="club-btn hidden sm:inline-flex">
              <Icon name={next.icon} className="h-4 w-4" />
            </button>
            <form action={signOut} className="hidden lg:block">
              <button type="submit" title={`Sair (${userEmail ?? "sem sessão"})`} className="club-btn">
                <Icon name="logout" className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </header>

      {drawer && <button aria-label="Fechar menu" className="fixed inset-0 z-40 cursor-default bg-black/60 lg:hidden" onClick={() => setDrawer(false)} />}

      <aside className={`side side-bg fixed inset-y-0 left-0 z-50 flex flex-col transition-transform duration-200 lg:hidden ${drawer ? "translate-x-0" : "invisible -translate-x-full"}`}>
        <div className="flex h-14 shrink-0 items-center justify-between px-4">
          <span className="font-display text-lg font-bold">Menu</span>
          <button type="button" aria-label="Fechar menu" onClick={() => setDrawer(false)} className="rounded-lg p-2 text-neutral-400">
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {NAV_GROUPS.map((g) => {
            // The group holding the current page never hides it.
            const folded = closed.includes(g.title) && g !== current;
            return (
              <div key={g.title} className="mb-2">
                <button type="button" onClick={() => toggleGroup(g.title)} aria-expanded={!folded} className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold uppercase text-neutral-500">
                  {g.title}
                  <Icon name="chevron" className={`h-4 w-4 ${folded ? "-rotate-90" : ""}`} />
                </button>
                {!folded && (
                  <ul>
                    {g.items.map((it) => (
                      <li key={it.href}>
                        <Link
                          href={it.href}
                          aria-current={isActive(pathname, it.href) ? "page" : undefined}
                          onClick={() => setDrawer(false)}
                          className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm aria-[current=page]:bg-white/10 aria-[current=page]:font-semibold"
                        >
                          <Icon name={it.icon} className="h-4 w-4 shrink-0" />
                          {it.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>
        <div className="flex gap-2 border-t border-white/10 p-3">
          <button type="button" onClick={toggleTheme} className="btn-soft flex flex-1 items-center justify-center gap-2 py-2 text-sm">
            <Icon name={next.icon} className="h-4 w-4" />
            {next.label}
          </button>
          <form action={signOut} className="flex-1">
            <button type="submit" className="btn-soft flex w-full items-center justify-center gap-2 py-2 text-sm">
              <Icon name="logout" className="h-4 w-4" />
              Sair
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
