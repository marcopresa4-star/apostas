import Link from "next/link";
import { Crest } from "./ui";
import PeekButton from "./GamePeek";
import { formatOdd } from "@/lib/multiples";
import { gamesOf, type Fixture, PlayedMatch, Prediction } from "@/lib/footballModel";
import { pickWhy, type Pick } from "@/lib/recommendation";

export interface RoundRow {
  fixture: Fixture;
  // "upcoming": predicted; "played": has its score; "missing": the date has
  // passed but the data has no result yet.
  status: "upcoming" | "played" | "missing";
  prediction: Prediction | null;
  pick: Pick | null;
  // A team with few games in the data: the estimate is shaky.
  fragile: boolean;
}

const pct = (p: number) => `${Math.round(p * 100)}%`;
const dot = (n: number) => n.toFixed(1).replace(".", ",");
const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

// The games of one round with what the model thinks of each: who wins, expected
// goals, over 2.5, both teams to score, and the bet it would suggest.
export default function RoundTable({
  rows,
  liga,
  fonte,
  matches,
}: {
  rows: RoundRow[];
  liga: string;
  fonte?: string;
  matches?: PlayedMatch[];
}) {
  return (
    <div className="match-grid">
      {rows.map(({ fixture: f, status, prediction: p, pick, fragile }, i) => (
        <article key={`${f.date}-${f.team1}-${f.team2}-${i}`} className="glass p-4">
          <p className="text-xs font-semibold text-neutral-500">
            {dayMonth(f.date)}
            {f.time ? ` · ${f.time}` : ""}
          </p>
          <Link
            href={`/estatisticas?${new URLSearchParams({ liga, casa: f.team1, fora: f.team2, ...(fonte === "sofa" ? { fonte: "sofa" } : {}) })}`}
            className="match-teams-link text-neutral-100 hover:text-emerald-300"
            title="Abrir a comparação destas equipas"
          >
            {[f.team1, f.team2].map((team, side) => (
              <span key={team}>
                <Crest name={team} size={30} />
                {team}
                {status === "played" && f.ft && <b>{f.ft[side]}</b>}
              </span>
            ))}
          </Link>

          {status === "upcoming" && p && (
            <PeekButton
              data={{
                title: `${dayMonth(f.date)}${f.time ? ` · ${f.time}` : ""}`,
                teams: [f.team1, f.team2].map((team, side) => ({
                  name: team,
                  form: matches ? gamesOf(matches, team).slice(0, 5).map((g) => g.result) : undefined,
                  value: pct(side === 0 ? p.fullTime.home : p.fullTime.away),
                  label: side === 0 ? "Casa" : "Fora",
                })),
                bar: { h: p.fullTime.home, d: p.fullTime.draw, a: p.fullTime.away },
                rows: [
                  { label: "Empate", value: pct(p.fullTime.draw) },
                  { label: "Golos esperados", value: `${dot(p.lambdaHome)} – ${dot(p.lambdaAway)}` },
                  { label: "Mais de 2,5 golos", value: pct(p.over["2.5"]) },
                  { label: "Ambas marcam", value: pct(p.bothScore) },
                  ...(pick ? [{ label: `Sugestão: ${pick.label}`, value: pct(pick.p) }] : []),
                ],
                href: `/estatisticas?${new URLSearchParams({ liga, casa: f.team1, fora: f.team2, ...(fonte === "sofa" ? { fonte: "sofa" } : {}) })}`,
                hrefLabel: "Abrir análise completa",
              }}
            />
          )}

          {status === "played" && <p className="text-xs text-neutral-500">Terminado</p>}
          {status === "missing" && (
            <p className="text-xs text-emerald-400">Já foi jogado, mas o resultado ainda não está nos dados.</p>
          )}

          {status === "upcoming" && p && (
            <>
              <div className="tri-bar" aria-hidden>
                <i className="bg-emerald-500" style={{ flexGrow: p.fullTime.home }} />
                <i className="bg-neutral-600" style={{ flexGrow: p.fullTime.draw }} />
                <i className="bg-sky-500" style={{ flexGrow: p.fullTime.away }} />
              </div>
              <div className="odds-split !grid-cols-3">
                {(
                  [
                    ["1", p.fullTime.home],
                    ["X", p.fullTime.draw],
                    ["2", p.fullTime.away],
                  ] as const
                ).map(([label, value]) => (
                  <span key={label} data-top={value === Math.max(p.fullTime.home, p.fullTime.draw, p.fullTime.away)}>
                    <small>{label}</small>
                    <b>{pct(value)}</b>
                  </span>
                ))}
              </div>
              <div className="chip-row">
                <span>Golos <b>{dot(p.lambdaHome)} – {dot(p.lambdaAway)}</b></span>
                <span>+2,5 <b>{pct(p.over["2.5"])}</b></span>
                <span>Ambas <b>{pct(p.bothScore)}</b></span>
              </div>
              {pick && (
                <div className="pick-box mt-auto">
                  <p className="text-sm font-semibold text-neutral-100">
                    {pick.label}
                    {fragile && (
                      <span
                        title="Uma das equipas tem poucos jogos nos dados: o modelo ainda não ganha à média da liga"
                        className="ml-1.5 rounded bg-emerald-950 px-1 text-[10px] font-semibold text-emerald-300"
                      >
                        frágil
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-neutral-500">
                    {pct(pick.p)} · <span className="text-emerald-400">compensa a partir de {formatOdd(pick.minOdd)}</span>
                  </p>
                  {matches && (
                    <details className="text-xs text-neutral-500">
                      <summary className="cursor-pointer">Porquê</summary>
                      {pickWhy(pick, { matches, home: f.team1, away: f.team2, prediction: p })}
                    </details>
                  )}
                </div>
              )}
            </>
          )}
        </article>
      ))}
    </div>
  );
}
