import CopyButton from "@/components/CopyButton";

// The person's week as a front page, from the picks already decided.
export default function WeekCover({
  won,
  lost,
  best,
  worst,
  bot,
}: {
  won: number;
  lost: number;
  best: string | null;
  worst: string | null;
  bot: { name: string; hits: number; total: number } | null;
}) {
  const total = won + lost;
  if (total === 0) return null;
  const rate = Math.round((won / total) * 100);
  const headline = rate >= 65 ? "Semana em cheio" : rate >= 50 ? "Semana positiva" : rate >= 35 ? "Semana apertada" : "Semana para esquecer";
  const summary = [
    `A minha semana no touchline: ${won} certas em ${total} (${rate}%).`,
    best ? `Melhor: ${best}.` : "",
    bot ? `Bot da semana: ${bot.name} (${bot.hits} em ${bot.total}).` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <article className="cover mb-4 max-w-4xl">
      <header>
        <b>touchline</b>
        <span>A tua semana · últimos 7 dias</span>
      </header>
      <h2>{headline}</h2>
      <p className="cover-score">
        <strong>{rate}%</strong>
        {won} certas e {lost} falhadas
      </p>
      <div className="cover-cols">
        {best && (
          <div>
            <small>A tua melhor</small>
            <p>{best}</p>
          </div>
        )}
        {worst && (
          <div>
            <small>A que mais custou</small>
            <p>{worst}</p>
          </div>
        )}
        {bot && (
          <div>
            <small>Bot da semana</small>
            <p>
              {bot.name} · {bot.hits} em {bot.total}
            </p>
          </div>
        )}
      </div>
      <CopyButton text={summary} />
    </article>
  );
}
