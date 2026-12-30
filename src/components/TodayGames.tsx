import Link from "next/link";
import { Crest } from "@/components/ui";

interface Row {
  time: string | null;
  home: string;
  away: string;
  cells: Record<string, number>;
}

const pct = (p: number): string => `${Math.round(p * 100)}%`;

// The day's games as a strip of scoreboard cards.
export default function TodayGames({ table, day }: { table: unknown; day: string }) {
  const leagues = Array.isArray(table) ? (table as { code: string; label: string; rows: Row[] }[]) : [];
  const games = leagues
    .flatMap((l) => (l.rows ?? []).map((r) => ({ ...r, code: l.code, league: l.label })))
    .sort((a, b) => `${a.time ?? ""}`.localeCompare(`${b.time ?? ""}`));

  return (
    <section className="games-strip" aria-label="Jogos de hoje">
      <header>
        <h2>Jogos de hoje</h2>
        <Link href="/estatisticas/jogos-dia">{games.length > 0 ? `Ver os ${games.length}` : "Jogos por dia"}</Link>
      </header>
      {games.length === 0 ? (
        <Link href="/estatisticas/jogos-dia" className="games-empty">
          Ainda não há jogos calculados para hoje. Abre “Jogos por dia” e aparecem aqui.
        </Link>
      ) : (
        <div>
          {games.slice(0, 12).map((g) => (
            <Link
              key={`${g.code}|${g.home}|${g.away}`}
              href={`/estatisticas?${new URLSearchParams({ liga: g.code, casa: g.home, fora: g.away, data_jogo: day })}`}
              className="game-card"
            >
              <small>
                <b>{g.time?.slice(0, 5) ?? "--:--"}</b> {g.league}
              </small>
              {[
                [g.home, g.cells.h],
                [g.away, g.cells.a],
              ].map(([team, p]) => (
                <span key={String(team)}>
                  <Crest name={String(team)} size={22} />
                  <em>{team}</em>
                  <strong>{pct(Number(p))}</strong>
                </span>
              ))}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
