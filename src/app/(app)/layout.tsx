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

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isAdmin = await getIsAdmin();

  return (
    <div className="shell-pad min-h-screen">
      <Sidebar userEmail={user?.email ?? null} isAdmin={isAdmin} />
      <div className="flex min-h-screen flex-col">
        {/* A page holding a wide table marks itself with data-wide to get more room. */}
        <PageMain>{children}</PageMain>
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
