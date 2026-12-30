"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Crest } from "@/components/ui";
import { formationLines } from "@/lib/formation";

interface Player {
  id?: number | null;
  name: string;
  pos?: string;
  rating?: number | null;
  goals?: number;
  minutes?: number;
  num: number | null;
  captain: boolean;
  sub: boolean;
}

interface Side {
  formation: string;
  players: Player[];
}

// Black or white numbers, whichever reads on the club colour.
const ink = (hex: string): string => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#10151f" : "#fff";
};

const near = (a: string, b: string): boolean =>
  [1, 3, 5].reduce((sum, i) => sum + Math.abs(Number.parseInt(a.slice(i, i + 2), 16) - Number.parseInt(b.slice(i, i + 2), 16)), 0) < 120;

const surname = (name: string): string => {
  const words = name.trim().split(" ");
  return words.length > 1 ? words.slice(1).join(" ") : name;
};

const POSITION: Record<string, string> = { G: "Guarda-redes", D: "Defesa", M: "Médio", F: "Avançado" };

// The sticker that pops up over a player. The photo only loads once it shows.
function Cromo({ player: p, team }: { player: Player; team: string }) {
  const [noPhoto, setNoPhoto] = useState(false);
  const played = (p.minutes ?? 0) > 0;
  return (
    <span className="cromo">
      {p.id && !noPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`https://api.sofascore.app/api/v1/player/${p.id}/image`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setNoPhoto(true)} />
      ) : null}
      <b>{p.name}</b>
      <small>
        {[p.num !== null ? `#${p.num}` : null, POSITION[p.pos ?? ""], team].filter(Boolean).join(" · ")}
      </small>
      {played ? (
        <small>
          {[p.rating ? `Nota ${p.rating.toFixed(1)}` : null, `${p.goals ?? 0} golos`, `${p.minutes} min`].filter(Boolean).join(" · ")}
        </small>
      ) : null}
      {p.id ? <em>Ver análise →</em> : null}
    </span>
  );
}

function Man({ player: p, color, team }: { player: Player; color: string; team: string }) {
  const [noPhoto, setNoPhoto] = useState(false);
  return (
    <>
      <span className="face" style={{ "--club": color } as React.CSSProperties}>
        {p.id && !noPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`https://api.sofascore.app/api/v1/player/${p.id}/image`} alt="" referrerPolicy="no-referrer" onError={() => setNoPhoto(true)} />
        ) : (
          <b>{surname(p.name).slice(0, 2)}</b>
        )}
        <i style={{ background: color, color: ink(color) }}>{p.num ?? "–"}</i>
        {p.rating ? <u>{p.rating.toFixed(1)}</u> : null}
      </span>
      <span className="who">
        {surname(p.name)}
        {p.captain ? <i>C</i> : null}
      </span>
      <Cromo player={p} team={team} />
    </>
  );
}

type View = "both" | "home" | "away";

function Eleven({ side, away, color, team, view }: { side: Side; away: boolean; color: string; team: string; view: View }) {
  const lines = formationLines(side.players.filter((p) => !p.sub).slice(0, 11), side.formation);
  const hidden = view !== "both" && view !== (away ? "away" : "home");
  // On its own a side spreads over the whole pitch.
  const reach = view === "both" ? 38 : 84;
  let order = 0;
  return lines.map((line, li) =>
    line.map((p, i) => {
      const depth = 6 + (li / Math.max(lines.length - 1, 1)) * reach;
      const across = ((i + 0.5) / line.length) * 100;
      const d = away ? 100 - depth : depth;
      const w = away ? 100 - across : across;
      const at = { "--d": `${d}%`, "--x": `${w}%`, "--goal": away ? "104%" : "-4%", "--i": order++ };
      const props = {
        className: `pitch-man${w < 40 ? " below" : ""}${d < 15 ? " from-left" : d > 85 ? " from-right" : ""}${hidden ? " off" : ""}`,
        style: at as React.CSSProperties,
      };
      const key = `${away}-${p.name}-${p.num ?? i}`;
      const body = <Man player={p} color={color} team={team} />;
      return p.id ? (
        <Link key={key} href={`/estatisticas/jogador?link=${p.id}`} prefetch={false} {...props}>
          {body}
        </Link>
      ) : (
        <div key={key} tabIndex={0} {...props}>
          {body}
        </div>
      );
    })
  );
}

export default function MatchPitch({
  eventId,
  homeName,
  awayName,
  homeColor,
  awayColor,
  compact = false,
}: {
  eventId: number;
  homeName: string;
  awayName: string;
  homeColor: string | null;
  awayColor: string | null;
  // Inside a live card: says what it is waiting for and drops its own title.
  compact?: boolean;
}) {
  const [sides, setSides] = useState<{ home: Side | null; away: Side | null } | null>(null);

  const [view, setView] = useState<View>("both");

  useEffect(() => {
    let live = true;
    fetch(`/api/sofascore/lineups?id=${eventId}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => live && setSides({ home: body?.home ?? null, away: body?.away ?? null }))
      .catch(() => live && setSides({ home: null, away: null }));
    return () => {
      live = false;
    };
  }, [eventId]);

  // No elevens yet: the block below already says so.
  if (!sides || (!sides.home && !sides.away)) {
    return compact ? <p className="mt-3 text-center text-xs text-neutral-500">{sides ? "Sem onzes para este jogo." : "A ler os onzes…"}</p> : null;
  }

  const home = homeColor ?? "#c8102e";
  let visitors = awayColor ?? "#f4f4f5";
  if (near(home, visitors)) visitors = near(home, "#f4f4f5") ? "#10151f" : "#f4f4f5";

  return (
    <section className={compact ? "match-pitch mt-3" : "match-pitch dash-card mb-3"}>
      {!compact && <h3 className="dash-title">Os onzes no relvado</h3>}
      <div className="pitch-switch" role="group" aria-label="Equipas no campo">
        <button type="button" aria-pressed={view === "home"} onClick={() => setView(view === "home" ? "both" : "home")}>
          <Crest name={homeName} size={26} />
          <b>{homeName}</b> <em>{sides.home?.formation ?? "sem onze"}</em>
        </button>
        <button type="button" aria-pressed={view === "both"} onClick={() => setView("both")}>
          Os dois
        </button>
        <button type="button" aria-pressed={view === "away"} onClick={() => setView(view === "away" ? "both" : "away")}>
          <em>{sides.away?.formation ?? "sem onze"}</em> <b>{awayName}</b>
          <Crest name={awayName} size={26} />
        </button>
      </div>
      <div className="turf">
        <span className="halfway" />
        <span className="box left" />
        <span className="box right" />
        {sides.home ? <Eleven side={sides.home} away={false} color={home} team={homeName} view={view} /> : null}
        {sides.away ? <Eleven side={sides.away} away color={visitors} team={awayName} view={view} /> : null}
      </div>
    </section>
  );
}
