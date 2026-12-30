import { CountUp, Crest, FormDots } from "./ui";
import { teamColor } from "@/lib/teamColors";

// Same hue as the crest's badge, so each side of the header takes its colour.
const hue = (name: string): number => {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};

// Three letters, as on a broadcast.
const code = (name: string): string => name.normalize("NFD").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();

export default async function MatchHero({
  league,
  home,
  away,
  chances,
  homeForm,
  awayForm,
}: {
  league: string;
  home: string;
  away: string;
  chances: { home: number; draw: number; away: number };
  // Last five results, most recent first.
  homeForm: ("V" | "E" | "D")[];
  awayForm: ("V" | "E" | "D")[];
}) {
  const [homeColor, awayColor] = await Promise.all([teamColor(home), teamColor(away)]);
  const slices = [
    { label: "Casa", value: chances.home, tone: "hero-home" },
    { label: "Empate", value: chances.draw, tone: "hero-draw" },
    { label: "Fora", value: chances.away, tone: "hero-away" },
  ];
  return (
    <div className="hero" style={
        {
          "--h1": hue(home),
          "--h2": hue(away),
          ...(homeColor ? { "--c1": homeColor } : {}),
          ...(awayColor ? { "--c2": awayColor } : {}),
        } as React.CSSProperties
      }>
      <p className="hero-league">{league}</p>
      {/* 1 · TV-style scorebug */}
      <div className="scorebug" aria-hidden>
        <i className="bug-home" />
        <b>{code(home)}</b>
        <span>{Math.round(chances.home * 100)}%</span>
        <em>X {Math.round(chances.draw * 100)}%</em>
        <span>{Math.round(chances.away * 100)}%</span>
        <b>{code(away)}</b>
        <i className="bug-away" />
      </div>
      <div className="hero-teams">
        <div className="hero-team">
          <Crest name={home} size={88} />
          <p>{home}</p>
          <span title="Últimos 5 jogos, o mais recente primeiro">
            <FormDots results={homeForm} />
          </span>
        </div>
        <div className="hero-odds">
          {slices.map((s) => (
            <span key={s.label} className={s.tone}>
              <b>
                <CountUp value={s.value * 100} suffix="%" />
              </b>
              <small>{s.label}</small>
            </span>
          ))}
        </div>
        <div className="hero-team">
          <Crest name={away} size={88} />
          <p>{away}</p>
          <span title="Últimos 5 jogos, o mais recente primeiro">
            <FormDots results={awayForm} />
          </span>
        </div>
      </div>
      <div className="hero-bar" aria-hidden>
        {slices.map((s) => (
          <i key={s.label} className={s.tone} style={{ flexGrow: s.value }} />
        ))}
      </div>
    </div>
  );
}
