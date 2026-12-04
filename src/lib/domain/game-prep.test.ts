import { describe, expect, it } from "vitest";
import {
  GAME_PREP_ITEMS,
  buildFolderScheduleSections,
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

describe("buildFolderScheduleSections", () => {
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

  const opponentGamesByOpponent = {
    Wofford: [
      { date: "2026-11-20", time: "19:00", label: "Wofford vs. Elon" },
      { date: "2026-11-24", time: "19:00", label: "Wofford at Furman" },
    ],
    "Coastal Carolina": [
      {
        date: "2026-11-30",
        time: "19:00",
        label: "Coastal Carolina vs. Charleston",
      },
    ],
  };

  it("builds one section per upcoming game, with Next/In two games headers", () => {
    const sections = buildFolderScheduleSections(
      games,
      opponentGamesByOpponent,
      new Set(),
      "2026-11-20",
    );
    expect(sections).toHaveLength(2);
    expect(sections[0]).toMatchObject({
      afterOpponent: null,
      nextOpponent: "Wofford",
      inTwoGamesOpponent: "Coastal Carolina",
    });
    expect(sections[1]).toMatchObject({
      afterOpponent: "Wofford",
      nextOpponent: "Coastal Carolina",
      inTwoGamesOpponent: null,
    });
  });

  it("lists each opponent game alongside its own update-due date, and the last one as final", () => {
    const sections = buildFolderScheduleSections(
      games,
      opponentGamesByOpponent,
      new Set(),
      "2026-11-20",
    );
    const woffordRows = sections[0].rows;
    expect(
      woffordRows.find((r) => r.description === "Wofford vs. Elon"),
    ).toMatchObject({ date: "2026-11-20", kind: "opponent_game" });
    expect(woffordRows.find((r) => r.kind === "folder_update")).toMatchObject({
      date: "2026-11-20",
      opponent: "Wofford",
    });
    const finalUpdate = woffordRows.find(
      (r) => r.kind === "folder_final_update",
    )!;
    expect(finalUpdate.date).toBe("2026-11-24");
    const print = woffordRows.find((r) => r.kind === "folder_print")!;
    expect(print.date).toBe("2026-11-25");
  });

  it("places the next opponent's ready-for-handoff date in the PRECEDING section", () => {
    const sections = buildFolderScheduleSections(
      games,
      opponentGamesByOpponent,
      new Set(),
      "2026-11-20",
    );
    const handoff = sections[0].rows.find((r) => r.kind === "folder_handoff")!;
    expect(handoff.opponent).toBe("Coastal Carolina");
    expect(handoff.date).toBe("2026-11-28"); // home game -> previous game's own date
    expect(handoff.description).toContain("(Wofford tip)");
    expect(sections[1].rows.some((r) => r.kind === "folder_handoff")).toBe(
      false,
    );
  });

  it("marks final-update and handoff rows done from doneKeys", () => {
    const doneKeys = new Set([
      "2026-11-28|Wofford|select_clips",
      "2026-12-05|Coastal Carolina|folder_handoff",
    ]);
    const sections = buildFolderScheduleSections(
      games,
      opponentGamesByOpponent,
      doneKeys,
      "2026-11-20",
    );
    expect(
      sections[0].rows.find((r) => r.kind === "folder_final_update")!.done,
    ).toBe(true);
    expect(
      sections[0].rows.find((r) => r.kind === "folder_handoff")!.done,
    ).toBe(true);
    expect(
      sections[1].rows.find((r) => r.kind === "folder_final_update")!.done,
    ).toBe(false);
  });

  it("drops rows before today and prunes sections left with nothing to show", () => {
    const sections = buildFolderScheduleSections(
      games,
      opponentGamesByOpponent,
      new Set(),
      "2026-11-25",
    );
    const woffordRows = sections[0].rows;
    expect(woffordRows.every((r) => r.date >= "2026-11-25")).toBe(true);
    expect(woffordRows.some((r) => r.description === "Wofford vs. Elon")).toBe(
      false,
    );
  });
});
