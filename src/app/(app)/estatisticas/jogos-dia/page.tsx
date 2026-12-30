import PageInfo from "@/components/PageInfo";
import CardsLoading from "@/components/Skeletons";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/requireAdmin";
import { LEAGUES, isInternational, isIntlCompetition } from "@/lib/footballData";
import { createClient } from "@/lib/supabase/server";
import { loadMaps } from "@/lib/sofaHistory";
import EstatisticasTabs from "@/components/EstatisticasTabs";
import DayFilters from "@/components/DayFilters";
import DayMatrix from "@/components/DayMatrix";
import DayDetail from "@/components/DayDetail";
import { first } from "@/lib/searchParams";
import Icon from "@/components/Icon";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const shift = (date: string, days: number): string => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dayMonth = (date: string): string => {
  const wd = new Date(`${date}T00:00:00`).toLocaleDateString("pt-PT", { weekday: "long", day: "2-digit", month: "2-digit" });
  return wd;
};

export default async function JogosDiaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const day = DATE.test(first(params.data)) ? first(params.data) : today;
  const pais = first(params.pais).trim();
  const ligaSel = first(params.liga).trim();
  const equipa = first(params.equipa).trim().toLowerCase();
  const refresh = first(params.refresh) === "1";
  const diretos = first(params.diretos) === "1";
  const detalhada = first(params.vista) === "detalhada";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const maps = user ? await loadMaps(supabase, user.id, "tournament").catch(() => []) : [];
  const codes = new Set(maps.map((m) => m.name_key));
  // Club leagues plus competitions of national sides (Nations League): both
  // live on a SofaScore tournament, so both can list the day's games.
  const leagues = LEAGUES.filter(
    (l) => codes.has(l.code) && (!isInternational(l.code) || isIntlCompetition(l.code))
  );
  const countryOf = (label: string): string => label.split("·")[0]?.trim() ?? label;
  const countries = [...new Set(leagues.map((l) => countryOf(l.label as string)))].sort((a, b) => a.localeCompare(b));
  const filterLeagues = leagues.map((l) => ({ code: l.code, label: l.label as string, country: countryOf(l.label as string) }));

  return (
    <div data-wide>
      <h1 className="hero-title mb-3"><Icon name="calc" className="mr-2 inline-block h-8 w-8 -translate-y-0.5 text-emerald-300" /> <span className="title-glow">Estatísticas</span><span className="hero-underline" /></h1>
      <PageInfo>
        Os jogos do dia das ligas mapeadas. Quando um jogo está a decorrer, aparece o minuto e abre direto na
        calculadora live.
      </PageInfo>

      <EstatisticasTabs />

      <nav className="day-strip" aria-label="Escolher o dia">
        {[-2, -1, 0, 1, 2, 3, 4].map((offset) => {
          const d = shift(day, offset);
          const date = new Date(`${d}T12:00:00`);
          const keep = { ...(pais ? { pais } : {}), ...(ligaSel ? { liga: ligaSel } : {}), ...(equipa ? { equipa } : {}), ...(detalhada ? { vista: "detalhada" } : {}) };
          return (
            <Link key={d} href={`/estatisticas/jogos-dia?${new URLSearchParams({ data: d, ...keep })}`} aria-current={offset === 0 ? "date" : undefined}>
              <small>
                {d === today ? "Hoje" : d === shift(today, -1) ? "Ontem" : d === shift(today, 1) ? "Amanhã" : date.toLocaleDateString("pt-PT", { weekday: "short" })}
              </small>
              <b>{date.getDate()}</b>
              <small>{date.toLocaleDateString("pt-PT", { month: "short" })}</small>
            </Link>
          );
        })}
      </nav>

      <div className="mb-4 flex max-w-4xl flex-wrap items-center gap-2">
        <Link
          href="/estatisticas/jogos-dia"
          className="btn-soft rounded-lg border border-white/[0.09] px-3 py-1.5 text-sm text-neutral-300 hover:border-white/[0.18]"
        >
          Hoje
        </Link>
        <form method="get" action="/estatisticas/jogos-dia" className="flex items-center gap-2">
          <input
            type="date"
            name="data"
            defaultValue={day}
            className="rounded-lg border border-white/[0.09] bg-white/[0.04] px-3 py-1.5 text-sm text-neutral-100 outline-none focus:border-emerald-500"
          />
          <button type="submit" className="btn-glow px-3 py-1.5 text-sm">
            Ver
          </button>
        </form>
        <span className="text-sm text-neutral-400">{dayMonth(day)}</span>
      </div>

      <DayFilters
        day={day}
        countries={countries}
        leagues={filterLeagues}
        initial={{ pais, liga: ligaSel, equipa: first(params.equipa).trim(), diretos: diretos ? "1" : "0", vista: detalhada ? "detalhada" : "compacta" }}
      />

      <Suspense
        key={`${day}|${pais}|${ligaSel}|${equipa}|${refresh ? "r" : ""}|${diretos ? "d" : ""}|${detalhada ? "D" : "c"}`}
        fallback={
          <CardsLoading
            text={
              detalhada
                ? "A calcular a detalhada… (históricos + odds por jogo: demora minutos à primeira, depois é cache)"
                : "A calcular a matriz… (carrega os históricos das ligas: demora minutos à primeira, depois é cache)"
            }
          />
        }
      >
        {detalhada ? (
          <DayDetail day={day} pais={pais} ligaSel={ligaSel} equipa={equipa} diretos={diretos} refresh={refresh} />
        ) : (
          <DayMatrix day={day} pais={pais} ligaSel={ligaSel} equipa={equipa} diretos={diretos} refresh={refresh} />
        )}
      </Suspense>
    </div>
  );
}
