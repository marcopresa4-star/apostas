"use client";

import { usePathname } from "next/navigation";
import { accentFor } from "@/lib/nav";

// The page area, tinted with the colour of the section being viewed.
// Each page has its own stadium, or at least its own part of one.
const PHOTOS: Record<string, [string, number]> = {
  "/resumo": ["old-trafford", 30],
  "/estatisticas/ao-vivo": ["wembley", 40],
  "/feed": ["emirates", 65],
  "/vista": ["old-trafford-ar", 70],
  "/estatisticas": ["anfield", 40],
  "/estatisticas/equipa": ["emirates", 35],
  "/estatisticas/jogador": ["anfield", 75],
  "/estatisticas/jogos-dia": ["wembley", 15],
  "/estatisticas/jornada": ["old-trafford", 75],
  "/estatisticas/classificacao": ["emirates", 50],
  "/estatisticas/perfil-liga": ["old-trafford-ar", 30],
  "/value": ["old-trafford-ar", 50],
  "/previsoes": ["anfield", 20],
  "/multiplas": ["wembley", 75],
  "/estatisticas/live": ["emirates", 80],
  "/bots": ["old-trafford", 55],
  "/planeamento": ["wembley", 55],
  "/notas": ["anfield", 90],
};

export default function PageMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  const [photo, y] = PHOTOS[pathname] ?? ["wembley", 40];

  return (
    <main
      key={pathname}
      style={{ "--accent": accentFor(pathname), "--foto": `url("/img/${photo}.jpg")`, "--foto-y": `${y}%` } as React.CSSProperties}
      className="mx-auto w-full max-w-5xl flex-1 px-4 py-4 pb-24 lg:px-7 lg:pb-8 has-[[data-wide]]:max-w-[96rem]"
    >
      {children}
    </main>
  );
}
