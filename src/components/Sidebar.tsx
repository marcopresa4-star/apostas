"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { signOut } from "@/app/(app)/actions";
import Icon from "@/components/Icon";
import Logo from "@/components/Logo";
import { useHtmlAttr } from "@/components/ui";
import { NAV_GROUPS } from "@/lib/nav";
import { toggleNavMode, toggleTheme } from "@/lib/prefs";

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

  const navRef = useRef<HTMLElement>(null);
  const glide = useRef<HTMLSpanElement>(null);
  // Written straight to the DOM: it follows layout (page, folded groups, rail),
  // not React state. The observer covers every way the list can change height.
  useEffect(() => {
    const nav = navRef.current;
    const pill = glide.current;
    if (!nav || !pill) return;
    const place = (): void => {
      const link = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!link || link.offsetHeight === 0) {
        pill.style.opacity = "0";
        return;
      }
      pill.style.opacity = "1";
      pill.style.height = `${link.offsetHeight}px`;
      pill.style.width = `${link.offsetWidth}px`;
      pill.style.transform = `translate(${link.offsetLeft}px, ${link.offsetTop}px)`;
      pill.style.setProperty("--accent", getComputedStyle(link).getPropertyValue("--accent"));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(nav);
    for (const child of nav.children) observer.observe(child);
    return () => observer.disconnect();
  }, [pathname, isAdmin, embed]);

  if (!isAdmin || embed) return null;

  const initial = (userEmail ?? "?").charAt(0).toUpperCase();
  const light = theme === "light";
  const next = light ? { label: "Escuro", icon: "moon" as const } : { label: "Claro", icon: "sun" as const };

  return (
    <>
      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-white/[0.06] bg-[#0e131e]/90 px-4 backdrop-blur-2xl lg:hidden">
        <button
          type="button"
          aria-label="Abrir menu"
          aria-expanded={drawer}
          onClick={() => setDrawer(true)}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05]"
        >
          <Icon name="menu" />
        </button>
        <Link href="/" className="flex items-center gap-2 font-display text-lg font-bold">
          <Logo className="h-8 w-8" />
          <span className="title-glow">Conde Analysis</span>
        </Link>
        <button
          type="button"
          aria-label="Pesquisar"
          onClick={() => window.dispatchEvent(new Event("apostas:palette"))}
          className="ml-auto mr-14 flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05]"
        >
          <Icon name="search" className="h-4 w-4" />
        </button>
      </header>

      {drawer && (
        <button
          aria-label="Fechar menu"
          className="fixed inset-0 z-40 cursor-default bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setDrawer(false)}
        />
      )}

      <aside
        className={`side fixed inset-y-0 left-0 z-50 flex flex-col border-r border-white/[0.07] side-bg transition-[transform,width] duration-300 ease-out lg:translate-x-0 ${
          drawer ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="rail-center flex h-16 shrink-0 items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-3">
            <Logo className="h-10 w-10 shrink-0" />
            <span className="rail-hide leading-none">
              <span className="title-glow block font-display text-lg font-bold tracking-tight">Conde Analysis</span>
            </span>
          </Link>
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={() => setDrawer(false)}
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 lg:hidden"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>

        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("apostas:palette"))}
            title="Pesquisar (Ctrl/⌘ K)"
            className="rail-center flex w-full items-center gap-2.5 rounded-xl border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-left text-[13px] text-neutral-400 hover:border-blue-400/40 hover:text-white"
          >
            <Icon name="search" className="h-4 w-4 shrink-0" />
            <span className="rail-hide flex-1">Pesquisar…</span>
            <kbd className="rail-hide rounded-md border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-neutral-400">⌘K</kbd>
          </button>
        </div>

        <nav ref={navRef} className="hover-scrollbar relative min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-4 pt-1">
          <span ref={glide} aria-hidden className="nav-glide" />
          {NAV_GROUPS.map((g) => {
            // The group holding the current page never hides it.
            const folded = closed.includes(g.title) && !g.items.some((it) => isActive(pathname, it.href));
            return (
              <div key={g.title} className="nav-group" data-closed={folded} style={{ "--accent": g.accent } as React.CSSProperties}>
                <button
                  type="button"
                  onClick={() => toggleGroup(g.title)}
                  aria-expanded={!folded}
                  className="rail-hide mb-1 flex w-full items-center justify-between rounded-md px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500 hover:text-neutral-200"
                >
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="nav-dot" />
                    {g.title}
                  </span>
                  <Icon name="chevron" className={`h-3.5 w-3.5 transition-transform ${folded ? "-rotate-90" : ""}`} />
                </button>
                <span aria-hidden className="rail-only mx-3 mb-1.5 block h-px bg-white/10" />
                <ul className="space-y-0.5">
                  {g.items.map((it) => {
                    const active = isActive(pathname, it.href);
                    return (
                      <li key={it.href}>
                        <Link
                          href={it.href}
                          title={it.label}
                          aria-current={active ? "page" : undefined}
                          onClick={() => setDrawer(false)}
                          className="nav-link rail-center"
                        >
                          <span aria-hidden className="nav-icon">
                            <Icon name={it.icon} className="h-[18px] w-[18px]" />
                            {it.live && <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-red-500" />}
                          </span>
                          <span className="rail-hide">{it.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 space-y-2 border-t border-white/[0.07] p-3">
          <div className="rail-col flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              title={`Mudar para tema ${next.label.toLowerCase()}`}
              className="flex h-9 flex-1 items-center justify-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.04] text-xs text-neutral-300 hover:border-blue-400/40 hover:text-white"
            >
              <Icon name={next.icon} className="h-4 w-4" />
              <span className="rail-hide">{next.label}</span>
            </button>
            <button
              type="button"
              onClick={toggleNavMode}
              title="Recolher / expandir o menu"
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.04] text-neutral-300 hover:border-blue-400/40 hover:text-white lg:flex"
            >
              <Icon name="panel" className="h-4 w-4" />
            </button>
          </div>
          <div className="glass-sm rail-center flex items-center gap-3 p-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
              {initial}
            </span>
            <p className="rail-hide min-w-0 flex-1 truncate text-xs text-neutral-300" title={userEmail ?? ""}>
              {userEmail ?? "Sem sessão"}
            </p>
            <form action={signOut} className="rail-hide">
              <button
                type="submit"
                title="Sair"
                className="rounded-lg p-1.5 text-neutral-400 hover:bg-red-950/50 hover:text-red-300"
              >
                <Icon name="logout" className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </aside>
    </>
  );
}
