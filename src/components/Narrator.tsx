import BotFigure from "@/components/BotFigure";
import type { TeamGame } from "@/lib/footballModel";

const points = (games: TeamGame[]) => games.reduce((s, g) => s + (g.result === "V" ? 3 : g.result === "E" ? 1 : 0), 0);
const share = (games: TeamGame[], f: (g: TeamGame) => boolean) => (games.length > 0 ? games.filter(f).length / games.length : 0);

// The robot tells the game in three sentences, all counted from the last games.
export default function Narrator({
  home,
  away,
  homeGames,
  awayGames,
  chances,
}: {
  home: string;
  away: string;
  homeGames: TeamGame[];
  awayGames: TeamGame[];
  chances: { home: number; draw: number; away: number };
}) {
  const h = homeGames.slice(0, 5);
  const a = awayGames.slice(0, 5);
  if (h.length === 0 || a.length === 0) return null;
  const ph = points(h);
  const pa = points(a);
  const form =
    ph === pa
      ? `Chegam iguais: ${ph} pontos cada nos últimos jogos.`
      : `Quem chega melhor é o ${ph > pa ? home : away}: ${Math.max(ph, pa)} pontos contra ${Math.min(ph, pa)} nos últimos jogos.`;
  const all = [...h, ...a];
  const over = share(all, (g) => g.gf + g.ga > 2.5);
  const both = share(all, (g) => g.gf > 0 && g.ga > 0);
  const usual = `Nos jogos recentes dos dois, ${Math.round(over * 100)}% tiveram 3 golos ou mais e em ${Math.round(both * 100)}% marcaram ambas.`;
  const [first, second] = (
    [
      [`a vitória do ${home}`, chances.home],
      ["o empate", chances.draw],
      [`a vitória do ${away}`, chances.away],
    ] as [string, number][]
  ).sort((x, y) => y[1] - x[1]);
  const doubt =
    first[1] - second[1] < 0.1
      ? `A dúvida é grande: ${first[0]} e ${second[0]} estão muito perto.`
      : `O modelo inclina-se para ${first[0]} (${Math.round(first[1] * 100)}%).`;

  return (
    <div className="narrator mb-3">
      <BotFigure market="home" size={84} />
      <div>
        <p>{form}</p>
        <p>{usual}</p>
        <p>{doubt}</p>
      </div>
    </div>
  );
}
