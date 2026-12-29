import { describe, it, expect } from "vitest";
import {
  MATCH_MARKET_GROUPS,
  bookOddValue,
  matchGoalkeeperMarketRows,
  matchMarketRows,
  parseBookOdd,
  parseMatchLineup,
} from "../matchPlayers";

const player = (
  id: number,
  name: string,
  over: Record<string, unknown> = {}
) => ({
  player: { id, name, shortName: name.split(" ").at(-1), position: "M", ...over },
  teamId: 10,
  position: "M",
  substitute: false,
  shirtNumber: id,
});

describe("parseMatchLineup", () => {
  it("reads a predicted lineup and drops substitutes", () => {
    const parsed = parseMatchLineup({
      confirmed: false,
      home: {
        players: [
          { ...player(1, "Guarda Redes", { position: "G" }), position: "G" },
          { ...player(2, "Suplente"), substitute: true },
          player(3, "Médio Casa"),
        ],
      },
      away: { players: [player(4, "Avançado Fora")] },
    })!;
    expect(parsed.confirmed).toBe(false);
    expect(parsed.home.map((p) => p.id)).toEqual([1, 3]);
    expect(parsed.away.map((p) => p.id)).toEqual([4]);
    expect(parsed.home[0]).toMatchObject({
      name: "Guarda Redes",
      shortName: "Redes",
      position: "G",
      jersey: "1",
      teamId: 10,
      isHome: true,
    });
    expect(parsed.away[0].isHome).toBe(false);
  });

  it("marks confirmed lineups and skips duplicates or nameless rows", () => {
    const parsed = parseMatchLineup({
      confirmed: true,
      home: {
        players: [
          player(1, "Titular"),
          player(1, "Titular repetido"),
          { player: { id: 2, name: "" }, position: "D", substitute: false },
        ],
      },
      away: { players: [] },
    })!;
    expect(parsed.confirmed).toBe(true);
    expect(parsed.home).toHaveLength(1);
    expect(parsed.away).toHaveLength(0);
  });

  it("returns null when there are no starters", () => {
    expect(parseMatchLineup(null)).toBeNull();
    expect(parseMatchLineup({ confirmed: false, home: { players: [] }, away: { players: [] } })).toBeNull();
  });
});

describe("matchMarketRows", () => {
  it("keeps only sheet/card markets (no body-part or xG lines)", () => {
    const rows = matchMarketRows([]);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.every((r) => (MATCH_MARKET_GROUPS as readonly string[]).includes(r.group))).toBe(true);
    const labels = rows.map((r) => r.label);
    expect(labels).toContain("1+ remate à baliza");
    expect(labels).toContain("1+ falta cometida");
    expect(labels).toContain("1+ cartão amarelo");
    expect(labels).not.toContain("1+ remate de pé esquerdo");
  });

  it("exposes goalkeeper-only markets separately", () => {
    const rows = matchGoalkeeperMarketRows([]);
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.every((r) => r.group === "Guarda-redes")).toBe(true);
    expect(rows.map((r) => r.label)).toContain("1+ defesa");
    expect(rows.map((r) => r.label)).toContain("Jogo sem sofrer golos");
  });
});

describe("bookmaker odd comparison", () => {
  it("parses decimal odds with dot or comma", () => {
    expect(parseBookOdd("1,85")).toBe(1.85);
    expect(parseBookOdd(" 2.5 ")).toBe(2.5);
    expect(parseBookOdd("2")).toBe(2);
    expect(parseBookOdd("")).toBeNull();
    expect(parseBookOdd("1")).toBeNull();
    expect(parseBookOdd("0,5")).toBeNull();
    expect(parseBookOdd("abc")).toBeNull();
  });

  it("computes EV and probability edge against the historical rate", () => {
    const v = bookOddValue(0.6, 10, 1.8)!;
    expect(v.ev).toBeCloseTo(0.08, 5);
    expect(v.edge).toBeCloseTo(0.6 - 1 / 1.8, 5);
    expect(bookOddValue(0.6, 0, 1.8)).toBeNull();
    expect(bookOddValue(0.6, 10, null)).toBeNull();
    expect(bookOddValue(0, 10, 2)!.ev).toBe(-1);
  });
});
