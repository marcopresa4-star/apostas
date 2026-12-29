"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/estatisticas", label: "Comparar equipas" },
  { href: "/estatisticas/equipa", label: "Análise equipa" },
  { href: "/estatisticas/jogador", label: "Análise jogador" },
  { href: "/estatisticas/jogos-dia", label: "Jogos por dia" },
  { href: "/estatisticas/jornada", label: "Jogos da jornada" },
  { href: "/estatisticas/live", label: "Calculadora live" },
  { href: "/estatisticas/classificacao", label: "Classificação e força" },
  { href: "/estatisticas/perfil-liga", label: "Perfil da liga" },
];

export default function EstatisticasTabs() {
  const pathname = usePathname();

  return (
    <nav className="tabs-bar top-14 lg:top-2">
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className="tab-pill"
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
