import PageInfo from "@/components/PageInfo";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/requireAdmin";
import { createClient } from "@/lib/supabase/server";
import { parseSofaPlayerId } from "@/lib/sofascore";
import { loadSofaPlayer } from "@/lib/sofaPlayer";
import { ScraperOffline } from "@/lib/sofaRaw";
import { first } from "@/lib/searchParams";
import EstatisticasTabs from "@/components/EstatisticasTabs";
import PlayerAnalysis from "@/components/PlayerAnalysis";
import Icon from "@/components/Icon";

export default async function JogadorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const link = first(params.link).trim();
  // A bare number is an id of any length (the pitch links that way; old players have short ones).
  const playerId = /^\d+$/.test(link) ? Number(link) : link ? parseSofaPlayerId(link) : null;

  return (
    <div data-wide>
      <h1 className="hero-title mb-3">
        <Icon name="search" className="mr-2 inline-block h-8 w-8 -translate-y-0.5 text-emerald-300" />{" "}
        <span className="title-glow">Análise Jogador</span>
        <span className="hero-underline" />
      </h1>
      <PageInfo>
        Cola o link do jogador no SofaScore e vê faltas, remates, pé esquerdo/direito, cabeça, xG, cartões e os
        mercados que esses números já cumpriram. Para guarda-redes mostra defesas, golos sofridos, jogos sem sofrer
        golos, % defesas, penalties, saídas em cruzamento e socos.
      </PageInfo>
      <EstatisticasTabs />

      <form action="/estatisticas/jogador" method="get" className="mb-4 flex max-w-4xl flex-wrap gap-2">
        <input
          type="text"
          name="link"
          defaultValue={link}
          placeholder="https://www.sofascore.com/football/player/nome/123456"
          className="min-w-[240px] flex-1 rounded-lg border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-sm text-neutral-100 outline-none transition-colors placeholder:text-neutral-600 focus:border-emerald-500"
        />
        <button
          type="submit"
          className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm font-medium text-emerald-300 transition hover:bg-emerald-500/25"
        >
          Analisar
        </button>
      </form>

      {!link && (
        <div className="glass max-w-4xl p-4 text-sm text-neutral-400">
          <p>
            Abre a página do jogador no SofaScore e cola aqui o endereço. Também aceita o id numérico do jogador.
          </p>
          <p className="mt-2 text-xs text-neutral-500">
            Exemplo: https://www.sofascore.com/football/player/santiago-gimenez/892141
          </p>
        </div>
      )}

      {link && playerId === null && (
        <div className="glass max-w-4xl border-amber-500/30 p-4 text-sm text-amber-300">
          Link inválido. Cola o link da página de um jogador do SofaScore (com <code>/player/</code> no
          endereço) ou o id numérico do jogador.
        </div>
      )}

      {link && playerId !== null && (
        <Suspense key={String(playerId)} fallback={<p className="text-sm text-neutral-500">A carregar jogador…</p>}>
          <PlayerBody playerId={playerId} />
        </Suspense>
      )}
    </div>
  );
}

async function PlayerBody({ playerId }: { playerId: number }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return <p className="text-sm text-neutral-400">Sessão inválida.</p>;

  let loaded: Awaited<ReturnType<typeof loadSofaPlayer>>;
  try {
    loaded = await loadSofaPlayer(supabase, user.id, playerId);
  } catch (err) {
    if (err instanceof ScraperOffline) {
      return (
        <div className="glass max-w-4xl px-4 py-6 text-sm text-neutral-400">
          SofaScore indisponível (scraper desligado ou a recusar leituras). Tenta outra vez quando o scraper
          responder.
        </div>
      );
    }
    return (
      <div className="glass max-w-4xl px-4 py-6 text-sm text-neutral-400">
        Não foi possível ler os dados deste jogador agora.
      </div>
    );
  }
  if (!loaded) {
    return (
      <div className="glass max-w-4xl px-4 py-6 text-center text-sm text-neutral-500">
        Jogador não encontrado no SofaScore (id {playerId}).
      </div>
    );
  }

  return (
    <PlayerAnalysis
      info={loaded.info}
      season={loaded.season}
      games={loaded.games}
      considered={loaded.considered}
      missingSheet={loaded.missingSheet}
      didNotPlay={loaded.didNotPlay}
      stale={loaded.stale}
    />
  );
}
