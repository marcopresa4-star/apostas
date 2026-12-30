import { createClient } from "@/lib/supabase/server";
import { cacheGet, cacheSet, DAY_MS } from "@/lib/sofaCache";
import { searchTeamId } from "@/lib/sofaLeague";
import { sofaRaw } from "@/lib/sofaRaw";
import { loadCrestIds } from "@/lib/crests";
import { slugify } from "@/lib/slugify";

// The club's main colour, as SofaScore lists it. Null (unknown team, scraper
// off) leaves the header with its generic colour. Kept for 30 days.
export async function teamColor(name: string): Promise<string | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const key = `teamcolor:${slugify(name)}`;
    const hit = await cacheGet(supabase, user.id, key, 30 * DAY_MS);
    if (typeof hit === "string") return hit || null;
    const ids = await loadCrestIds(supabase, user.id);
    const id = ids[slugify(name).replace(/-/g, "")] ?? (await searchTeamId(supabase, user.id, name));
    if (!id) return null;
    const body = await sofaRaw<{ team?: { teamColors?: { primary?: unknown } } }>(`/team/${id}`);
    if (!body) return null;
    const primary = body.team?.teamColors?.primary;
    const color = typeof primary === "string" && /^#[0-9a-f]{6}$/i.test(primary) ? primary : "";
    await cacheSet(supabase, user.id, key, color);
    return color || null;
  } catch {
    return null;
  }
}
