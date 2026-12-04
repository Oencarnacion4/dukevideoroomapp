import { describe, expect, it } from "vitest";
import { parseFolderSchedule } from "./folder-schedule";

// A trimmed fragment of the real schedule-2026-27.json, kept close to the
// actual file so the parser is tested against real shapes, not invented ones.
const SAMPLE = JSON.stringify({
  season: "2026–27",
  stages: [
    {
      stage: "STARTING DECEMBER 3",
      next: "Georgia",
      in_two_games: "Campbell",
      rows: [
        [
          "Tue, Dec 1",
          "Georgia vs. Boston College (most recent game)",
          "5:00 PM",
        ],
        ["Wed, Dec 2", "GEORGIA FOLDER PRINTED AND READY", "Morning"],
        ["Fri, Dec 4", "GEORGIA FOLDER READY (Harvard tip)", "2:00 PM"],
        ["Sat, Dec 5", "Campbell vs. Norfolk State", "2:00 PM"],
        ["Sun, Dec 6", "CAMPBELL FOLDER UPDATE DUE", "Morning"],
        ["Tue, Dec 8", "DUKE vs. Georgia (New York, N.Y.)", "9:00 PM"],
      ],
    },
    {
      stage: "AFTER DUKE PLAYS NOTRE DAME",
      next: "Clemson",
      in_two_games: "Miami",
      rows: [
        ["Sat, Jan 23", "Miami at Virginia Tech", "6:00 PM"],
        ["Wed, Jan 27", "Clemson at Miami", "7:00 PM"],
        ["Sat, Jan 30", "Miami vs. Wake Forest", "TBD"],
        ["Sat, Jan 30", "DUKE at Clemson", "TBD"],
      ],
    },
  ],
});

describe("parseFolderSchedule", () => {
  it("pulls out opponent games, skipping Duke rows and folder-deadline rows", () => {
    const { games, errors } = parseFolderSchedule(SAMPLE);
    expect(errors).toHaveLength(0);
    expect(games).toContainEqual({
      opponent: "Georgia",
      date: "2026-12-01",
      time: "17:00",
      label: "Georgia vs. Boston College (most recent game)",
    });
    expect(games).toContainEqual({
      opponent: "Campbell",
      date: "2026-12-05",
      time: "14:00",
      label: "Campbell vs. Norfolk State",
    });
    expect(games.some((g) => g.label.startsWith("DUKE"))).toBe(false);
    expect(games.some((g) => g.label.includes("FOLDER"))).toBe(false);
  });

  it("assigns December dates to 2026 and January dates to 2027", () => {
    const { games } = parseFolderSchedule(SAMPLE);
    const miamiGame = games.find(
      (g) => g.opponent === "Miami" && g.label === "Miami at Virginia Tech",
    )!;
    expect(miamiGame.date).toBe("2027-01-23");
  });

  it("gives a TBD time slot a null time, a real time slot a parsed time", () => {
    const { games } = parseFolderSchedule(SAMPLE);
    const campbell = games.find(
      (g) => g.label === "Campbell vs. Norfolk State",
    )!;
    expect(campbell.time).toBe("14:00");
    const tbd = games.find((g) => g.label === "Miami vs. Wake Forest")!;
    expect(tbd.time).toBeNull();
  });

  it("files one game under both folders when it affects two opponents (Clemson at Miami)", () => {
    const { games } = parseFolderSchedule(SAMPLE);
    const clemsonAtMiami = games.filter((g) => g.label === "Clemson at Miami");
    expect(clemsonAtMiami.map((g) => g.opponent).sort()).toEqual([
      "Clemson",
      "Miami",
    ]);
  });

  it("ignores a third-party opponent that Duke never actually plays", () => {
    const { games } = parseFolderSchedule(SAMPLE);
    expect(games.some((g) => g.opponent === "Boston College")).toBe(false);
    expect(games.some((g) => g.opponent === "Norfolk State")).toBe(false);
    expect(games.some((g) => g.opponent === "Virginia Tech")).toBe(false);
  });

  it("reports invalid JSON instead of throwing", () => {
    const { games, errors } = parseFolderSchedule("not json");
    expect(games).toHaveLength(0);
    expect(errors[0]).toMatch(/valid JSON/);
  });
});
