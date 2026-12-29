import { createClient } from "@/lib/supabase/server";
import { loadMatchPlayers } from "@/lib/sofaPlayer";
import { ScraperOffline } from "@/lib/sofaRaw";
import MatchPlayers from "@/components/MatchPlayers";

// Async server wrapper streamed inside the match report: it only asks the
// scraper for the lineup + each starter's recent sheets, so the rest of the
// comparison renders while this block fills in.
export default async function MatchPlayersLoader({
  userId,
  eventId,
  homeName,
  awayName,
}: {
  userId: string;
  eventId: number;
  homeName: string;
  awayName: string;
}) {
  const supabase = await createClient();
  let loaded: Awaited<ReturnType<typeof loadMatchPlayers>>;
  try {
    loaded = await loadMatchPlayers(supabase, userId, eventId);
  } catch (err) {
    if (err instanceof ScraperOffline) {
      return (
        <div className="glass p-4 text-sm text-neutral-400">
          <h3 className="text-sm font-semibold text-neutral-300">Jogadores do jogo</h3>
          <p className="mt-1 text-xs">
            SofaScore indisponível (scraper desligado ou a recusar leituras). Tenta outra vez quando o
            scraper responder.
          </p>
        </div>
      );
    }
    return (
      <div className="glass p-4 text-sm text-neutral-400">
        <h3 className="text-sm font-semibold text-neutral-300">Jogadores do jogo</h3>
        <p className="mt-1 text-xs">Não foi possível ler os onzes e os mercados de jogador agora.</p>
      </div>
    );
  }

  if (!loaded || loaded.players.length === 0) {
    return (
      <div className="glass p-4 text-sm text-neutral-400">
        <h3 className="text-sm font-semibold text-neutral-300">Jogadores do jogo</h3>
        <p className="mt-1 text-xs">
          Ainda não há onzes (prováveis ou confirmados) deste jogo no SofaScore. Volta a tentar mais perto
          do apito inicial.
        </p>
      </div>
    );
  }

  return (
    <MatchPlayers
      confirmed={loaded.confirmed}
      players={loaded.players}
      stale={loaded.stale}
      consideredEvents={loaded.consideredEvents}
      maxGames={loaded.maxGames}
      mainTournamentId={loaded.mainTournamentId}
      mainTournamentName={loaded.mainTournamentName}
      homeName={homeName}
      awayName={awayName}
    />
  );
}
