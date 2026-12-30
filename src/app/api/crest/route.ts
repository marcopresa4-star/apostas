// Badge for a team the page only knows by name: finds its SofaScore id once
// (same search and 30-day cache the league tables use) and redirects to it.
import { createClient } from "@/lib/supabase/server";
import { cacheGet, cacheSet, HOUR_MS } from "@/lib/sofaCache";
import { searchTeamId } from "@/lib/sofaLeague";
import { slugify } from "@/lib/slugify";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response(null, { status: 401 });

  const name = (new URL(request.url).searchParams.get("name") ?? "").trim().slice(0, 80);
  if (!name) return new Response(null, { status: 400 });

  // A miss is remembered for an hour, so one unknown name is not searched on
  // every page view.
  const key = `teamid:${slugify(name)}`;
  if ((await cacheGet(supabase, user.id, key, HOUR_MS)) === 0) return new Response(null, { status: 404 });

  const id = await searchTeamId(supabase, user.id, name).catch(() => null);
  if (!id) {
    await cacheSet(supabase, user.id, key, 0).catch(() => {});
    return new Response(null, { status: 404 });
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: `https://api.sofascore.app/api/v1/team/${id}/image`,
      "Cache-Control": "private, max-age=86400",
    },
  });
}
