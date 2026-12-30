import { createClient } from "@/lib/supabase/server";
import { getIsAdmin } from "@/lib/requireAdmin";
import Sidebar from "@/components/Sidebar";
import Assistente from "@/components/Assistente";
import BotsWatcher from "@/components/BotsWatcher";
import BotToasts from "@/components/BotToasts";
import FeedWatcher from "@/components/FeedWatcher";
import Spotlight from "@/components/Spotlight";
import CommandPalette from "@/components/CommandPalette";
import MobileNav from "@/components/MobileNav";
import PageMain from "@/components/PageMain";
import { CrestIdsProvider, LeagueIdsProvider } from "@/components/ui";
import { loadMaps } from "@/lib/sofaHistory";
import { LEAGUES } from "@/lib/footballData";
import { loadCrestIds } from "@/lib/crests";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isAdmin = await getIsAdmin();
  const crestIds = user ? await loadCrestIds(supabase, user.id).catch(() => ({})) : {};

  const leagueIds: Record<string, number> = {};
  const maps = user ? await loadMaps(supabase, user.id, "tournament").catch(() => []) : [];
  for (const m of maps) {
    if (m.sofascore_id <= 0) continue;
    leagueIds[m.name_key] = m.sofascore_id;
    const label = LEAGUES.find((l) => l.code === m.name_key)?.label;
    if (label) leagueIds[label] = m.sofascore_id;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Sidebar userEmail={user?.email ?? null} isAdmin={isAdmin} />
      <div className="flex flex-1 flex-col">
        {/* A page holding a wide table marks itself with data-wide to get more room. */}
        <CrestIdsProvider ids={crestIds}>
          <LeagueIdsProvider ids={leagueIds}>
            <PageMain>{children}</PageMain>
          </LeagueIdsProvider>
        </CrestIdsProvider>
      </div>
      {/* The global watcher polls on every page; with no enabled bots the
          check answers empty immediately, so no per-navigation flag needed. */}
      <BotsWatcher />
      <BotToasts />
      <FeedWatcher />
      <Spotlight />
      <CommandPalette />
      <MobileNav />
      <Assistente />
    </div>
  );
}
