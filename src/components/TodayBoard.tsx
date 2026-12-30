import Link from "next/link";
import { Crest, FormDots } from "@/components/ui";
import Countdown from "@/components/Countdown";
import OddsBar from "@/components/OddsBar";
import TodayList from "@/components/TodayList";
import BotFigure from "@/components/BotFigure";
import { teamColor } from "@/lib/teamColors";
import type { MatrixLeague } from "@/components/DayMatrix";

const pct = (p: number): string => `${Math.round(p * 100)}%`;

// Markets worth calling a tip. "Over 1,5" is left out: it is nearly always the
// likeliest, so it would fill all three places.
const TIPS: [string, string][] = [
  ["o25", "Mais de 2,5 golos"],
  ["btts", "Ambas marcam"],
  ["h", "Vitória casa"],
  ["a", "Vitória fora"],
];

// The day's featured game, strongest tips and full list, all from the same
// model table as "Jogos por dia".
export default async function TodayBoard({
  table,
  day,
  followed,
}: {
  table: MatrixLeague[];
  day: string;
  followed: string[];
}) {
  const games = table
    .flatMap((l) => l.rows.map((r) => ({ ...r, code: l.code, league: l.label })))
    .sort((a, b) => `${a.time ?? ""}`.localeCompare(`${b.time ?? ""}`));
  const href = (g: (typeof games)[number]) =>
    `/estatisticas?${new URLSearchParams({ liga: g.code, casa: g.home, fora: g.away, data_jogo: day })}`;

  if (games.length === 0) {
    return (
      <section className="t-feature dash-card">
        <h3 className="dash-title">Jogos de hoje</h3>
        <span className="mb-2 flex justify-center">
          <BotFigure market="home" size={84} />
        </span>
        <p className="text-sm text-neutral-500">
          Não há jogos para hoje nas tuas ligas, ou não foi possível lê-los.{" "}
          <Link href="/estatisticas/jogos-dia" className="font-semibold text-emerald-400">
            Ver Jogos por dia
          </Link>
        </p>
      </section>
    );
  }

  // A followed game first; otherwise the clearest favourite with enough data.
  const solid = games.filter((g) => !g.fragile);
  const pool = solid.length > 0 ? solid : games;
  const featured =
    games.find((g) => followed.includes(`${g.home}|${g.away}`)) ??
    pool.reduce((top, g) => (Math.max(g.cells.h, g.cells.a) > Math.max(top.cells.h, top.cells.a) ? g : top));

  // One tip per game, the three most likely.
  const tips = solid
    .map((g) => {
      const [key, label] = TIPS.reduce((top, t) => ((g.cells[t[0]] ?? 0) > (g.cells[top[0]] ?? 0) ? t : top));
      return { g, label, p: g.cells[key] ?? 0 };
    })
    .sort((a, b) => b.p - a.p)
    .slice(0, 3);

  const [c1, c2] = await Promise.all([teamColor(featured.home), teamColor(featured.away)]);
  const colours = { ...(c1 ? { "--c1": c1 } : {}), ...(c2 ? { "--c2": c2 } : {}) } as React.CSSProperties;

  return (
    <>
      <Link href={href(featured)} className="t-feature feature ink-dark" style={colours}>
        <small>
          Jogo em destaque · {featured.time?.slice(0, 5) ?? "--:--"} · {featured.league}
          {featured.time && <Countdown time={featured.time.slice(0, 5)} />}
        </small>
        <span className="feature-teams">
          {(
            [
              [featured.home, featured.formH],
              [featured.away, featured.formA],
            ] as const
          ).map(([team, form]) => (
            <span key={team}>
              <Crest name={team} size={64} />
              <b>{team}</b>
              <FormDots results={[...(form ?? [])]} />
            </span>
          ))}
        </span>
        <span className="feature-odds">
          {(
            [
              ["Casa", featured.cells.h],
              ["Empate", featured.cells.d],
              ["Fora", featured.cells.a],
            ] as const
          ).map(([label, p]) => (
            <span key={label}>
              <b>{pct(p)}</b>
              {label}
            </span>
          ))}
        </span>
        <OddsBar h={featured.cells.h} d={featured.cells.d} a={featured.cells.a} />
      </Link>

      <section className="t-picks dash-card">
        <h3 className="dash-title">Palpites mais fortes do dia</h3>
        {tips.length === 0 && <p className="text-xs text-neutral-500">Sem jogos com dados suficientes para um palpite.</p>}
        {tips.map(({ g, label, p }) => (
          <Link key={`${g.code}|${g.home}|${g.away}`} href={href(g)} className="hj-tip">
            <span className="hj-pair">
              <Crest name={g.home} size={30} />
              <Crest name={g.away} size={30} />
            </span>
            <p className="min-w-0 flex-1">
              <b>{label}</b>
              <small>
                {g.home} – {g.away}
              </small>
            </p>
            <strong className="hj-ring" style={{ "--p": Math.round(p * 100) } as React.CSSProperties}>
              <span>{pct(p)}</span>
            </strong>
          </Link>
        ))}
        <p className="mt-1 text-[11px] text-neutral-500">Probabilidade do modelo: não diz se a odd compensa.</p>
      </section>

      <TodayList
        games={games.map((g) => ({
          key: `${g.code}|${g.home}|${g.away}`,
          href: href(g),
          time: g.time?.slice(0, 5) ?? "--:--",
          league: g.league,
          home: g.home,
          away: g.away,
          cells: g.cells,
          formH: g.formH ?? [],
          formA: g.formA ?? [],
        }))}
      />
    </>
  );
}
