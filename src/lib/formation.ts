// The feed has no coordinates: players come listed keeper first, then by line in
// the order the formation reads ("4-3-3": four defenders, three mids, three up).
export function formationLines<T>(starters: T[], formation: string): T[][] {
  const pool = [...starters];
  const keeper = pool.shift();
  if (keeper === undefined) return [];
  const parts = formation
    .split("-")
    .map((n) => Number.parseInt(n, 10))
    .filter((n) => n > 0 && n <= 10);
  const sizes = parts.length > 0 ? parts : [4, 4, 2];
  const lines: T[][] = [[keeper]];
  for (const size of sizes) {
    const take = pool.splice(0, size);
    if (take.length > 0) lines.push(take);
  }
  // The data sometimes lists a player too many.
  if (pool.length > 0) lines[lines.length - 1].push(...pool);
  return lines;
}
