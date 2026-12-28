"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon, { type IconName } from "@/components/Icon";
import { CountUp } from "@/components/ui";

const SHORTCUTS: { href: string; icon: IconName; title: string; text: string; accent: string }[] = [
  { href: "/estatisticas/ao-vivo", icon: "live", title: "Ao vivo agora", text: "Tudo o que está a decorrer", accent: "248 113 113" },
  { href: "/estatisticas", icon: "scale", title: "Comparar equipas", text: "Previsão e valor por jogo", accent: "96 165 250" },
  { href: "/value", icon: "gem", title: "Value Bets", text: "Onde as odds pagam bem", accent: "251 191 36" },
  { href: "/planeamento", icon: "plan", title: "Planeamento Live", text: "Prepara o dia de jogos", accent: "167 139 250" },
];

// Decorative half pitch drawn behind the greeting.
function Pitch() {
  return (
    <svg aria-hidden viewBox="0 0 400 240" preserveAspectRatio="xMaxYMid slice" className="home-pitch" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path pathLength={1} className="pitch-line" d="M20 10h370v220H20zM205 10v220" />
      <circle pathLength={1} className="pitch-line" cx="205" cy="120" r="44" />
      <path pathLength={1} className="pitch-line" d="M390 55h-66v130h66M390 88h-26v64h26M324 92c-22 12-22 44 0 56M20 55h66v130H20" />
    </svg>
  );
}

function greeting(h: number): string {
  if (h < 6) return "Boa madrugada";
  if (h < 13) return "Bom dia";
  if (h < 20) return "Boa tarde";
  return "Boa noite";
}

export default function HomeHero({ following, watching }: { following: number; watching: number }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);

  const time = now?.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) ?? "--:--:--";
  const date = now?.toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" }) ?? "";

  return (
    <section className="mb-7">
      <div className="home-banner">
        <Pitch />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="home-date">{date || "\u00a0"}</p>
            <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-5xl">
              {now ? greeting(now.getHours()) : "Olá"},
              <span className="home-gradient block">hora de analisar.</span>
            </h1>
            <p className="mt-3 font-mono text-sm tabular-nums text-neutral-300">{time}</p>
          </div>
          <div className="flex gap-3 xl:mr-4">
            <div className="home-stat">
              <p className="font-display text-4xl font-extrabold leading-none text-amber-300"><CountUp value={following} /></p>
              <p className="mt-2 text-xs text-neutral-300">★ A seguir</p>
            </div>
            <div className="home-stat">
              <p className="font-display text-4xl font-extrabold leading-none text-sky-300"><CountUp value={watching} /></p>
              <p className="mt-2 text-xs text-neutral-300">Em acompanhamento</p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {SHORTCUTS.map((s) => (
          <Link key={s.href} href={s.href} className="shortcut" style={{ "--accent": s.accent } as React.CSSProperties}>
            <span className="flex items-start justify-between">
              <span className="icon-badge h-11 w-11">
                <Icon name={s.icon} className="h-5 w-5" />
              </span>
              <Icon name="arrow" className="shortcut-arrow h-4 w-4" />
            </span>
            <span className="mt-4 block font-display text-base font-bold text-neutral-100">{s.title}</span>
            <span className="mt-0.5 block text-xs text-neutral-400">{s.text}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
