import type { IconName } from "@/components/Icon";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  live?: boolean;
}

export interface NavGroup {
  title: string;
  accent: string; // "r g b" of the area's colour, used as --accent
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Hoje",
    accent: "46 158 117",
    items: [
      { href: "/", label: "Jogos", icon: "home" },
      { href: "/resumo", label: "Resumo do dia", icon: "news" },
    ],
  },
  {
    title: "Ao vivo",
    accent: "46 158 117",
    items: [
      { href: "/estatisticas/ao-vivo", label: "Ao vivo agora", icon: "live", live: true },
      { href: "/feed", label: "Em direto", icon: "broadcast", live: true },
      { href: "/vista", label: "Vista Dinâmica", icon: "layout" },
    ],
  },
  {
    title: "Estatísticas",
    accent: "91 127 166",
    items: [
      { href: "/estatisticas", label: "Comparar equipas", icon: "scale" },
      { href: "/estatisticas/equipa", label: "Análise equipa", icon: "search" },
      { href: "/estatisticas/jogador", label: "Análise jogador", icon: "search" },
      { href: "/estatisticas/jogos-dia", label: "Jogos por dia", icon: "calendar" },
      { href: "/estatisticas/jornada", label: "Jogos da jornada", icon: "rounds" },
      { href: "/estatisticas/classificacao", label: "Classificação e força", icon: "chart" },
      { href: "/estatisticas/perfil-liga", label: "Perfil da liga", icon: "chart" },
    ],
  },
  {
    title: "Apostas",
    accent: "199 154 59",
    items: [
      { href: "/value", label: "Value Bets", icon: "gem" },
      { href: "/previsoes", label: "Previsões do dia", icon: "sparkle" },
      { href: "/multiplas", label: "Múltiplas", icon: "dice" },
      { href: "/estatisticas/live", label: "Calculadora live", icon: "calc" },
    ],
  },
  {
    title: "Ferramentas",
    accent: "124 154 140",
    items: [
      { href: "/bots", label: "Bots", icon: "bot" },
      { href: "/planeamento", label: "Planeamento Live", icon: "plan" },
      { href: "/notas", label: "Notas", icon: "note" },
    ],
  },
  {
    title: "Sistema",
    accent: "138 153 171",
    items: [
      { href: "/estatisticas/calibracao", label: "Calibração", icon: "target" },
      { href: "/estatisticas/mapa", label: "Mapa SofaScore", icon: "map" },
    ],
  },
];

export function accentFor(pathname: string): string {
  const group = NAV_GROUPS.find((g) => g.items.some((it) => it.href === pathname));
  return (group ?? NAV_GROUPS[0]).accent;
}
