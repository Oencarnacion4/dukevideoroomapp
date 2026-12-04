import { describe, expect, it } from "vitest";
import {
  GAME_PREP_ITEMS,
  buildFolderScheduleRows,
  folderHandoffDueDate,
  gamePrepItemsFor,
  gamePrepItemsForGame,
  gamePrepSummary,
  lastOpponentGameBefore,
  prepItemDueDate,
  prepItemStatus,
  selectClipsNeedsRecheck,
  type OpponentGame,
  type PreviousGameInfo,
} from "./game-prep";
import type { GameSummary } from "./games";

const personnel = GAME_PREP_ITEMS.find((i) => i.key === "personnel_extendeds")!;
const recentClips = GAME_PREP_ITEMS.find((i) => i.key === "recent_clips")!;

describe("prepItemDueDate", () => {
  it("computes the due date N days before game day", () => {
    expect(prepItemDueDate(personnel, "2026-12-01")).toBe("2026-11-24");
  });

  it("returns null for the optional item", () => {
    expect(prepItemDueDate(recentClips, "2026-12-01")).toBeNull();
  });
});

describe("prepItemStatus", () => {
  it("is done when marked done, regardless of date", () => {
    expect(prepItemStatus(personnel, true, "2026-12-01", "2026-12-01")).toBe(
      "done",
    );
  });

  it("is optional for the no-deadline item", () => {
    expect(prepItemStatus(recentClips, false, "2026-12-01", "2026-11-20")).toBe(
      "optional",
    );
  });

  it("is overdue once today is past the due date and it's not done", () => {
    expect(prepItemStatus(personnel, false, "2026-12-01", "2026-11-25")).toBe(
      "overdue",
    );
  });

  it("is due_today exactly on the due date", () => {
    expect(prepItemStatus(personnel, false, "2026-12-01", "2026-11-24")).toBe(
      "due_today",
    );
  });

  it("is upcoming before the due date", () => {
    expect(prepItemStatus(personnel, false, "2026-12-01", "2026-11-20")).toBe(
      "upcoming",
    );
  });
});

describe("gamePrepSummary", () => {
  it("counts only required items, ignoring the optional one", () => {
    const summary = gamePrepSummary(
      { personnel_extendeds: true, select_clips: false, recent_clips: true },
      "2026-12-01",
      "2026-11-20",
    );
    expect(summary.totalRequired).toBe(5);
    expect(summary.doneCount).toBe(1);
  });

  it("isn't overdue while an undone item's due date hasn't arrived yet", () => {
    // select_clips is due 2026-11-27 (4 days before game); today is still before that.
    const summary = gamePrepSummary(
      { personnel_extendeds: true },
      "2026-12-01",
      "2026-11-26",
    );
    expect(summary.hasOverdue).toBe(false);
  });

  it("has no overdue when everything required is done", () => {
    const summary = gamePrepSummary(
      {
        folder_handoff: true,
        personnel_extendeds: true,
        select_clips: true,
        ato_bob_sob: true,
        blue_ribbon: true,
      },
      "2026-12-01",
      "2026-12-01",
    );
    expect(summary.doneCount).toBe(5);
    expect(summary.hasOverdue).toBe(false);
  });

  it("flags overdue when an undone required item's due date has passed", () => {
    const summary = gamePrepSummary({}, "2026-12-01", "2026-12-01");
    expect(summary.hasOverdue).toBe(true);
  });
});

describe("gamePrepItemsFor", () => {
  it("adds Late game, due the same day as Blue Ribbon, for a Power 5 opponent", () => {
    const items = gamePrepItemsFor("North Carolina");
    const lateGame = items.find((i) => i.key === "late_game")!;
    const blueRibbon = items.find((i) => i.key === "blue_ribbon")!;
    expect(lateGame).toBeDefined();
    expect(lateGame.dueDaysBefore).toBe(blueRibbon.dueDaysBefore);
  });

  it("leaves Late game off the checklist for a non-Power 5 opponent", () => {
    const items = gamePrepItemsFor("Coastal Carolina");
    expect(items.find((i) => i.key === "late_game")).toBeUndefined();
  });

  it("totals 5 required items for a Power 5 opponent, 4 otherwise", () => {
    const power5Summary = gamePrepSummary(
      {},
      "2026-12-01",
      "2026-11-01",
      gamePrepItemsFor("North Carolina"),
    );
    const otherSummary = gamePrepSummary(
      {},
      "2026-12-01",
      "2026-11-01",
      gamePrepItemsFor("Coastal Carolina"),
    );
    expect(power5Summary.totalRequired).toBe(6);
    expect(otherSummary.totalRequired).toBe(5);
  });
});

describe("lastOpponentGameBefore", () => {
  const games: OpponentGame[] = [
    { date: "2026-11-20", time: "19:00", label: "vs. Alabama" },
    { date: "2026-11-27", time: "19:00", label: "at Florida" },
    { date: "2026-12-02", time: null, label: "vs. Auburn" }, // after our game, not eligible
  ];

  it("picks the latest game strictly before game day", () => {
    const last = lastOpponentGameBefore(games, "2026-12-01");
    expect(last?.label).toBe("at Florida");
  });

  it("is null when the opponent has no games before game day", () => {
    expect(lastOpponentGameBefore([], "2026-12-01")).toBeNull();
  });
});

describe("gamePrepItemsForGame", () => {
  const games: OpponentGame[] = [
    { date: "2026-11-27", time: "19:00", label: "at Florida" },
  ];

  it("repoints Select clips at the opponent's actual last game", () => {
    const items = gamePrepItemsForGame("Coastal Carolina", "2026-12-01", games);
    const selectClips = items.find((i) => i.key === "select_clips")!;
    expect(prepItemDueDate(selectClips, "2026-12-01")).toBe("2026-11-27");
    expect(selectClips.dueNote).toContain("at Florida");
  });

  it("falls back to the fixed offset when we don't know the opponent's schedule", () => {
    const items = gamePrepItemsForGame("Coastal Carolina", "2026-12-01", []);
    const selectClips = items.find((i) => i.key === "select_clips")!;
    expect(prepItemDueDate(selectClips, "2026-12-01")).toBe("2026-11-27");
    expect(selectClips.dueNote).toBeUndefined();
  });

  it("has no Folder handoff deadline at all when the previous game is unknown", () => {
    const items = gamePrepItemsForGame(
      "Coastal Carolina",
      "2026-12-01",
      games,
      null,
    );
    const handoff = items.find((i) => i.key === "folder_handoff")!;
    expect(prepItemDueDate(handoff, "2026-12-01")).toBeNull();
  });

  it("points Folder handoff at the previous game's shootaround when we were home", () => {
    const previous: PreviousGameInfo = { date: "2026-11-28", homeAway: "home" };
    const items = gamePrepItemsForGame(
      "Coastal Carolina",
      "2026-12-01",
      games,
      previous,
    );
    const handoff = items.find((i) => i.key === "folder_handoff")!;
    expect(prepItemDueDate(handoff, "2026-12-01")).toBe("2026-11-28");
    expect(handoff.dueNote).toContain("shootaround");
  });

  it("points Folder handoff at the day before when we traveled for the previous game", () => {
    const previous: PreviousGameInfo = { date: "2026-11-28", homeAway: "away" };
    const items = gamePrepItemsForGame(
      "Coastal Carolina",
      "2026-12-01",
      games,
      previous,
    );
    const handoff = items.find((i) => i.key === "folder_handoff")!;
    expect(prepItemDueDate(handoff, "2026-12-01")).toBe("2026-11-27");
    expect(handoff.dueNote).toContain("trip");
  });
});

describe("folderHandoffDueDate", () => {
  it("is the previous game's own date when we were home for it", () => {
    expect(folderHandoffDueDate({ date: "2026-11-28", homeAway: "home" })).toBe(
      "2026-11-28",
    );
  });

  it("is the day before when we traveled for the previous game", () => {
    expect(folderHandoffDueDate({ date: "2026-11-28", homeAway: "away" })).toBe(
      "2026-11-27",
    );
  });

  it("is the day before for a neutral-site previous game too", () => {
    expect(
      folderHandoffDueDate({ date: "2026-11-28", homeAway: "neutral" }),
    ).toBe("2026-11-27");
  });

  it("is null when there's no previous game to anchor off of", () => {
    expect(folderHandoffDueDate(null)).toBeNull();
  });
});

describe("selectClipsNeedsRecheck", () => {
  const games: OpponentGame[] = [
    { date: "2026-11-27", time: "19:00", label: "at Florida" },
  ];

  it("is true when the opponent played again after clips were marked done", () => {
    expect(
      selectClipsNeedsRecheck(games, "2026-12-01", "2026-11-20T10:00:00Z"),
    ).toBe(true);
  });

  it("is false when nothing happened since clips were marked done", () => {
    expect(
      selectClipsNeedsRecheck(games, "2026-12-01", "2026-11-28T10:00:00Z"),
    ).toBe(false);
  });

  it("is false when the item isn't done yet", () => {
    expect(selectClipsNeedsRecheck(games, "2026-12-01", null)).toBe(false);
  });
});

describe("buildFolderScheduleRows", () => {
  const games: GameSummary[] = [
    {
      date: "2026-11-28",
      opponent: "Wofford",
      home_away: "home",
      location: "Cameron",
      start_time: "19:00:00",
    },
    {
      date: "2026-12-05",
      opponent: "Coastal Carolina",
      home_away: "away",
      location: "Conway",
      start_time: "19:00:00",
    },
  ];

  it("interleaves each game with its own required due dates, chronologically", () => {
    const rows = buildFolderScheduleRows(games, {}, new Set(), "2026-11-20");
    for (let i = 0; i < rows.length - 1; i++) {
      expect(rows[i].date <= rows[i + 1].date).toBe(true);
    }
    const woffordGame = rows.find(
      (r) => r.kind === "game" && r.opponent === "Wofford",
    )!;
    const coastalGame = rows.find(
      (r) => r.kind === "game" && r.opponent === "Coastal Carolina",
    )!;
    expect(woffordGame.date).toBe("2026-11-28");
    expect(coastalGame.date).toBe("2026-12-05");
    // Three rows land on Wofford's game day (its own row, plus two of
    // Coastal's due dates) — the game itself sorts first among the tie.
    const tiedOnGameDay = rows.filter((r) => r.date === "2026-11-28");
    expect(tiedOnGameDay.length).toBeGreaterThan(1);
    expect(tiedOnGameDay[0]).toBe(woffordGame);
  });

  it("drops games before today but keeps their deadlines out of the list too", () => {
    const rows = buildFolderScheduleRows(games, {}, new Set(), "2026-12-01");
    expect(rows.every((r) => r.opponent === "Coastal Carolina")).toBe(true);
  });

  it("times the away game's Folder handoff off the previous (home) game's own date", () => {
    const rows = buildFolderScheduleRows(games, {}, new Set(), "2026-11-20");
    const handoff = rows.find((r) => r.itemKey === "folder_handoff")!;
    expect(handoff.date).toBe("2026-11-28");
    expect(handoff.description).toContain("at Coastal Carolina");
  });

  it("marks a row done when its key is in doneKeys", () => {
    const doneKeys = new Set(["2026-12-05|Coastal Carolina|ato_bob_sob"]);
    const rows = buildFolderScheduleRows(games, {}, doneKeys, "2026-11-20");
    const atoRow = rows.find(
      (r) => r.itemKey === "ato_bob_sob" && r.opponent === "Coastal Carolina",
    )!;
    expect(atoRow.done).toBe(true);
    const otherRow = rows.find(
      (r) => r.itemKey === "blue_ribbon" && r.opponent === "Coastal Carolina",
    )!;
    expect(otherRow.done).toBe(false);
  });
});
