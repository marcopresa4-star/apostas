import { describe, it, expect } from "vitest";
import {
  average,
  averageNullable,
  filterPlayerGames,
  goalkeeperMarkets,
  goalkeeperSample,
  playerMarkets,
  savePercentage,
  summarizeSeason,
  type PlayerGame,
  type PlayerSeasonRow,
} from "../playerStats";
import { parseSofaPlayerId } from "../sofascore";

function game(over: Partial<PlayerGame> = {}): PlayerGame {
  return {
    eventId: 1,
    date: "2026-11-01",
    timestamp: 1_790_000_000,
    tournament: "Liga",
    tournamentId: 1,
    seasonYear: "26/27",
    isHome: true,
    opponent: "B",
    scoreFor: 1,
    scoreAgainst: 0,
    started: true,
    minutes: 90,
    fouls: 1,
    wasFouled: 1,
    shots: 2,
    shotsOnTarget: 1,
    shotsOffTarget: 1,
    shotsBlocked: 0,
    hitWoodwork: 0,
    goals: 0,
    assists: 0,
    duelsWon: 3,
    duelsLost: 3,
    tackles: 2,
    interceptions: 1,
    dribblesWon: 1,
    passes: 30,
    passesAccurate: 25,
    rating: 7,
    leftFoot: 1,
    rightFoot: 1,
    head: 0,
    shotGoals: 0,
    shotSaves: 1,
    shotMisses: 1,
    shotBlocks: 0,
    shotPosts: 0,
    xg: 0.2,
    yellow: 0,
    red: 0,
    saves: null,
    goalsConceded: null,
    penaltySave: null,
    penaltyFaced: null,
    highClaims: null,
    punches: null,
    savedInsideBox: null,
    goalsPrevented: null,
    ...over,
  };
}

describe("parseSofaPlayerId", () => {
  it("reads SofaScore player links", () => {
    expect(parseSofaPlayerId("https://www.sofascore.com/football/player/santiago-gimenez/892141")).toBe(892141);
    expect(parseSofaPlayerId("https://www.sofascore.com/player/santiago-gimenez/892141/")).toBe(892141);
    expect(parseSofaPlayerId("sofascore.com/player/892141")).toBe(892141);
    expect(parseSofaPlayerId("892141")).toBe(892141);
  });

  it("rejects match and team links", () => {
    expect(parseSofaPlayerId("https://www.sofascore.com/football/match/arsenal-chelsea/abc/id:12345678")).toBeNull();
    expect(parseSofaPlayerId("https://www.sofascore.com/team/fc-porto/3002")).toBeNull();
    expect(parseSofaPlayerId("")).toBeNull();
  });
});

describe("filterPlayerGames", () => {
  const games = [
    game({ eventId: 1, isHome: true, tournamentId: 1 }),
    game({ eventId: 2, isHome: false, tournamentId: 1 }),
    game({ eventId: 3, isHome: true, tournamentId: 2 }),
    game({ eventId: 4, isHome: false, tournamentId: 2 }),
  ];

  it("filters by venue and competition before the last-N cap", () => {
    expect(
      filterPlayerGames(games, { lastN: 2, venue: "home", competition: "all", mainTournamentId: 1 }).map(
        (g) => g.eventId
      )
    ).toEqual([1, 3]);
    expect(
      filterPlayerGames(games, { lastN: 5, venue: "all", competition: "main", mainTournamentId: 1 }).map(
        (g) => g.eventId
      )
    ).toEqual([1, 2]);
    expect(
      filterPlayerGames(games, { lastN: 1, venue: "away", competition: "main", mainTournamentId: 2 }).map(
        (g) => g.eventId
      )
    ).toEqual([4]);
  });
});

describe("playerMarkets", () => {
  it("keeps shotmap/card games in their own denominators", () => {
    const games = [
      game({ fouls: 3, shots: 2, leftFoot: 2, rightFoot: 0, head: 0, yellow: 1 }),
      game({ fouls: 0, shots: 1, leftFoot: 1, rightFoot: 1, head: 0, yellow: 0 }),
      game({ fouls: 1, shots: 0, leftFoot: null, rightFoot: null, head: null, yellow: null }),
    ];
    const rows = playerMarkets(games);
    const byLabel = (label: string) => rows.find((r) => r.label === label)!;
    expect(byLabel("3+ faltas cometidas")).toMatchObject({ sample: 3, hits: 1, rate: 1 / 3 });
    expect(byLabel("1+ remate")).toMatchObject({ sample: 3, hits: 2 });
    expect(byLabel("1+ remate de pé esquerdo")).toMatchObject({ sample: 2, hits: 2, rate: 1 });
    expect(byLabel("1+ remate de cabeça")).toMatchObject({ sample: 2, hits: 0, fair: null });
    expect(byLabel("1+ cartão amarelo")).toMatchObject({ sample: 2, hits: 1, rate: 0.5, fair: 2 });
  });
});

describe("goalkeeperMarkets", () => {
  const keeper = (over: Partial<PlayerGame> = {}): PlayerGame =>
    game({
      saves: 2,
      goalsConceded: 1,
      penaltySave: 0,
      penaltyFaced: 0,
      highClaims: 1,
      punches: 0,
      savedInsideBox: 1,
      goalsPrevented: 0.4,
      ...over,
    });

  it("computes saves, clean sheets and keeper-only lines, skipping outfield rows", () => {
    const games = [
      keeper({
        eventId: 1,
        saves: 3,
        goalsConceded: 0,
        penaltySave: 1,
        penaltyFaced: 1,
        highClaims: 2,
        punches: 1,
      }),
      keeper({ eventId: 2, saves: 0, goalsConceded: 2, highClaims: 0 }),
      game({ eventId: 3 }), // no keeper sheet (saves null): stays out
    ];
    const rows = goalkeeperMarkets(games);
    const byLabel = (label: string) => rows.find((r) => r.label === label)!;
    expect(rows.every((r) => r.group === "Guarda-redes" && r.sample === 2)).toBe(true);
    expect(byLabel("1+ defesa")).toMatchObject({ sample: 2, hits: 1, rate: 0.5, fair: 2 });
    expect(byLabel("3+ defesas")).toMatchObject({ sample: 2, hits: 1 });
    expect(byLabel("4+ defesas")).toMatchObject({ sample: 2, hits: 0, fair: null });
    expect(byLabel("Jogo sem sofrer golos")).toMatchObject({ sample: 2, hits: 1 });
    expect(byLabel("2+ golos sofridos")).toMatchObject({ sample: 2, hits: 1 });
    expect(byLabel("1+ defesa de penalty")).toMatchObject({ sample: 2, hits: 1 });
    expect(byLabel("1+ saída em cruzamento")).toMatchObject({ sample: 2, hits: 1 });
    expect(byLabel("1+ soco")).toMatchObject({ sample: 2, hits: 1 });
    expect(goalkeeperSample(games)).toHaveLength(2);
  });

  it("computes save percentage only from games with keeper data", () => {
    const games = [keeper({ saves: 3, goalsConceded: 2 }), game({ eventId: 2 })];
    expect(savePercentage(games)).toBeCloseTo(0.6, 6);
    expect(savePercentage([game()])).toBeNull();
  });
});

describe("summarizeSeason", () => {
  const row = (year: string, tournament: string, goals: number): PlayerSeasonRow => ({
    year,
    tournamentId: 1,
    tournamentName: tournament,
    seasonId: 1,
    stats: {
      appearances: 1,
      minutes: 90,
      goals,
      assists: 0,
      shots: 2,
      shotsOnTarget: 1,
      fouls: 1,
      wasFouled: 0,
      yellow: 0,
      red: 0,
      xg: 0.5,
      saves: 0,
      cleanSheets: 0,
      goalsConceded: 0,
      goalsPrevented: 0,
      highClaims: 0,
      punches: 0,
      penaltySaves: 0,
      penaltyFaced: 0,
    },
  });

  it("adds all competitions of the preferred season", () => {
    const s = summarizeSeason(
      [row("26/27", "Liga", 2), row("26/27", "Taça", 1), row("25/26", "Liga", 9)],
      "26/27"
    )!;
    expect(s.year).toBe("26/27");
    expect(s.goals).toBe(3);
    expect(s.appearances).toBe(2);
    expect(s.tournaments).toEqual(["Liga", "Taça"]);
  });

  it("falls back to the first available season", () => {
    const s = summarizeSeason([row("25/26", "Liga", 9)], "26/27")!;
    expect(s.year).toBe("25/26");
    expect(s.goals).toBe(9);
  });
});

describe("average", () => {
  it("does per game and per 90", () => {
    const games = [game({ minutes: 90, fouls: 2 }), game({ minutes: 45, fouls: 1 })];
    expect(average(games, (g) => g.fouls, "game")).toBe(1.5);
    expect(average(games, (g) => g.fouls, "90")).toBe(2);
    expect(averageNullable(games, (g) => g.xg, "game")).toBe(0.2);
    expect(averageNullable([game({ leftFoot: null })], (g) => g.leftFoot, "game")).toBeNull();
  });
});
