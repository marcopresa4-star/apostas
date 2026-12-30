import type { SupabaseClient } from "@supabase/supabase-js";
import { loadMaps } from "@/lib/sofaHistory";

const key = (name: string): string => name.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");

// Reads only what is already stored: no scraper call just to draw a badge.
export async function loadCrestIds(supabase: SupabaseClient, userId: string): Promise<Record<string, number>> {
  const ids: Record<string, number> = {};
  const { data } = await supabase
    .from("sofascore_cache")
    .select("key, payload")
    .eq("user_id", userId)
    .like("key", "teamid:%");
  for (const row of (data ?? []) as { key: string; payload: unknown }[]) {
    if (typeof row.payload === "number" && row.payload > 0) ids[key(row.key.slice("teamid:".length))] = row.payload;
  }
  // The user's own links win over searched ids.
  for (const m of await loadMaps(supabase, userId, "team")) {
    if (m.sofascore_id <= 0) continue;
    for (const name of [m.name, m.local_name]) if (name) ids[key(name)] = m.sofascore_id;
  }
  return ids;
}
