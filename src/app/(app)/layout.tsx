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
import { CrestIdsProvider } from "@/components/ui";
import { loadCrestIds } from "@/lib/crests";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isAdmin = await getIsAdmin();
  const crestIds = user ? await loadCrestIds(supabase, user.id).catch(() => ({})) : {};

  return (
    <div className="flex min-h-screen flex-col">
      <Sidebar userEmail={user?.email ?? null} isAdmin={isAdmin} />
      <div className="flex flex-1 flex-col">
        {/* A page holding a wide table marks itself with data-wide to get more room. */}
        <CrestIdsProvider ids={crestIds}>
          <PageMain>{children}</PageMain>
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
