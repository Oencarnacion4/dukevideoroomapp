import type { HomeAway } from "@/lib/types";
import { gameTitle, isPower5Opponent, type GameSummary } from "./games";
import { addDays, daysBetween } from "./time";

export type GamePrepItemKey =
  | "folder_handoff"
  | "personnel_extendeds"
  | "select_clips"
  | "ato_bob_sob"
  | "blue_ribbon"
  | "late_game"
  | "recent_clips";

export interface GamePrepItemDef {
  key: GamePrepItemKey;
  label: string;
  hint: string;
  /** Days before game day this is due — null for the optional item, which has no deadline. */
  dueDaysBefore: number | null;
  required: boolean;
  /** Only shows up for Power 5 opponents — see isPower5Opponent. */
  power5Only?: boolean;
  /** Set when dueDaysBefore was recomputed from a real opponent game rather than the fixed default — shown instead of a plain "Due" date. */
  dueNote?: string;
}

/** One of an opponent's own games, scouted for scheduling the next folder update. */
export interface OpponentGame {
  date: string;
  time: string | null;
  label: string;
}

/** The opponent's own game closest to (but before) our tip — the one Select clips should wait for and follow. */
export function lastOpponentGameBefore(
  games: OpponentGame[],
  gameDate: string,
): OpponentGame | null {
  const eligible = games.filter((g) => g.date < gameDate);
  if (eligible.length === 0) return null;
  return eligible.reduce((latest, g) => (g.date > latest.date ? g : latest));
}

/**
 * True once the opponent has played again after Select clips was already
 * marked done — the clips were cut from film that's now out of date.
 */
export function selectClipsNeedsRecheck(
  games: OpponentGame[],
  gameDate: string,
  selectClipsDoneAt: string | null,
): boolean {
  if (!selectClipsDoneAt) return false;
  const doneDate = selectClipsDoneAt.slice(0, 10);
  return games.some((g) => g.date < gameDate && g.date > doneDate);
}

/** Duke's own previous game — what Folder handoff's deadline is timed off of, not this game's opponent. */
export interface PreviousGameInfo {
  date: string;
  homeAway: HomeAway | null;
}

/**
 * Folder handoff has nothing to do with this game's opponent — it's due by
 * the PREVIOUS Duke game's shootaround if that one's at home, or the day
 * before it if we're traveling for it. Null (no deadline yet) when we don't
 * know the previous game — only possible for the very first tracked game.
 */
export function folderHandoffDueDate(
  previousGame: PreviousGameInfo | null,
): string | null {
  if (!previousGame) return null;
  return previousGame.homeAway === "home"
    ? previousGame.date
    : addDays(previousGame.date, -1);
}

/** The fixed scouting checklist, ported from the "OPPONENT SCOUTING UPDATE" memo. */
export const GAME_PREP_ITEMS: GamePrepItemDef[] = [
  {
    key: "folder_handoff",
    label: "Folder ready for handoff",
    hint: "Ready by the previous game's shootaround if we're home, or before we leave for the previous game's trip if we're away.",
    dueDaysBefore: null,
    required: true,
  },
  {
    key: "personnel_extendeds",
    label: "Personnel Extendeds",
    hint: 'One sorter per player ("#? Player Name") with all Possessions + Assists, in a Personnel Extendeds folder on the server under the game folder.',
    dueDaysBefore: 7,
    required: true,
  },
  {
    key: "select_clips",
    label: "Select clips",
    hint: "Watch the extendeds, flag ~20 clips/guy (makes + How-To-Guard), organized into a sorter by player, sent to coaches.",
    dueDaysBefore: 4,
    required: true,
  },
  {
    key: "ato_bob_sob",
    label: "ATOs / BOBs / SOBs",
    hint: "Pulled and on the server.",
    dueDaysBefore: 3,
    required: true,
  },
  {
    key: "blue_ribbon",
    label: "Blue Ribbon + folders",
    hint: "Made (not printed yet).",
    dueDaysBefore: 3,
    required: true,
  },
  {
    key: "late_game",
    label: "Late game",
    hint: "Pull their late-game/crunch-time sets and execution — how they play the last few minutes of a close game. Power 5 opponents only.",
    dueDaysBefore: 3,
    required: true,
    power5Only: true,
  },
  {
    key: "recent_clips",
    label: "Recent-game clips",
    hint: "Optional — if the opponent played within a week of us, clip personnel/sets from it if you want. Good practice, not required.",
    dueDaysBefore: null,
    required: false,
  },
];

/** The checklist that applies to a specific game — adds Late game for Power 5 opponents, otherwise the fixed list. */
export function gamePrepItemsFor(opponent: string): GamePrepItemDef[] {
  const power5 = isPower5Opponent(opponent);
  return GAME_PREP_ITEMS.filter((item) => !item.power5Only || power5);
}

/**
 * Same as gamePrepItemsFor, but recomputes deadlines from real schedule
 * data when we have it: Select clips follows the opponent's actual last
 * game before our tip instead of the fixed "4 days before" guess, and
 * Folder handoff follows Duke's own previous game instead of having no
 * deadline at all.
 */
export function gamePrepItemsForGame(
  opponent: string,
  gameDate: string,
  opponentGames: OpponentGame[],
  previousGame: PreviousGameInfo | null = null,
): GamePrepItemDef[] {
  const items = gamePrepItemsFor(opponent);
  const last = lastOpponentGameBefore(opponentGames, gameDate);
  const handoffDue = folderHandoffDueDate(previousGame);

  return items.map((item) => {
    if (item.key === "select_clips" && last) {
      return {
        ...item,
        dueDaysBefore: daysBetween(last.date, gameDate),
        dueNote: `Due the night of their ${last.label}`,
      };
    }
    if (item.key === "folder_handoff" && handoffDue) {
      return {
        ...item,
        dueDaysBefore: daysBetween(handoffDue, gameDate),
        dueNote:
          previousGame?.homeAway === "home"
            ? "Ready by their shootaround before our previous game"
            : "Ready before we leave for our previous game's trip",
      };
    }
    return item;
  });
}

export type PrepItemStatus =
  | "done"
  | "overdue"
  | "due_today"
  | "upcoming"
  | "optional";

/** "YYYY-MM-DD" due date for an item relative to the game date, or null for the optional item. */
export function prepItemDueDate(
  item: GamePrepItemDef,
  gameDate: string,
): string | null {
  if (item.dueDaysBefore == null) return null;
  return addDays(gameDate, -item.dueDaysBefore);
}

export function prepItemStatus(
  item: GamePrepItemDef,
  done: boolean,
  gameDate: string,
  today: string,
): PrepItemStatus {
  if (done) return "done";
  if (item.dueDaysBefore == null) return "optional";
  const due = prepItemDueDate(item, gameDate)!;
  if (due < today) return "overdue";
  if (due === today) return "due_today";
  return "upcoming";
}

export interface GamePrepSummary {
  doneCount: number;
  totalRequired: number;
  hasOverdue: boolean;
}

/** Roll-up for a game's list row: how much of the required checklist is done, and whether anything's overdue. */
export function gamePrepSummary(
  doneByKey: Partial<Record<GamePrepItemKey, boolean>>,
  gameDate: string,
  today: string,
  // Defaults to the non-Power 5 checklist — callers that care about a specific opponent pass gamePrepItemsFor(opponent).
  items: GamePrepItemDef[] = GAME_PREP_ITEMS.filter((item) => !item.power5Only),
): GamePrepSummary {
  const required = items.filter((item) => item.required);
  const doneCount = required.filter((item) => doneByKey[item.key]).length;
  const hasOverdue = required.some(
    (item) =>
      !doneByKey[item.key] &&
      prepItemStatus(item, false, gameDate, today) === "overdue",
  );
  return { doneCount, totalRequired: required.length, hasOverdue };
}

/** One line of the chronological folder schedule — a Duke game, an opponent's own game, or one of their folder's lifecycle dates. */
export type ScheduleRowKind =
  | "duke_game"
  | "opponent_game"
  | "folder_update"
  | "folder_final_update"
  | "folder_print"
  | "folder_handoff";

export interface ScheduleRow {
  date: string;
  time: string | null;
  description: string;
  kind: ScheduleRowKind;
  opponent: string;
  done?: boolean;
}

/** One window of the schedule, bounded by two consecutive Duke games — matches a page of the printed "AFTER DUKE PLAYS ___" master schedule. */
export interface FolderScheduleSection {
  afterOpponent: string | null;
  nextOpponent: string;
  inTwoGamesOpponent: string | null;
  rows: ScheduleRow[];
}

/**
 * Builds the chronological folder schedule, grouped the same way as the
 * printed "DUKE BASKETBALL FOLDER MASTER SCHEDULE" doc: one section per
 * upcoming Duke game ("AFTER DUKE PLAYS ___ / Next: ___ / In two games:
 * ___"), each listing that opponent's own games with their folder's
 * update/final-update/print dates, plus the following opponent's
 * ready-for-handoff date once it's known.
 */
export function buildFolderScheduleSections(
  games: GameSummary[],
  opponentGamesByOpponent: Record<string, OpponentGame[]>,
  doneKeys: Set<string>,
  today: string,
): FolderScheduleSection[] {
  const titleFor = (game: GameSummary) =>
    gameTitle({ ...game, session_type: "Game" });

  // Every row keyed by which game's section it belongs in — a handoff date
  // is computed off the FOLLOWING game but shown a section early, since
  // that's when the opponent is still "two games out" and getting ready.
  const rowsByIdx = new Map<number, ScheduleRow[]>();
  const pushRow = (idx: number, row: ScheduleRow) => {
    const list = rowsByIdx.get(idx);
    if (list) list.push(row);
    else rowsByIdx.set(idx, [row]);
  };

  games.forEach((game, idx) => {
    const previous = idx > 0 ? games[idx - 1] : null;
    const previousInfo: PreviousGameInfo | null = previous
      ? { date: previous.date, homeAway: previous.home_away }
      : null;

    pushRow(idx, {
      date: game.date,
      time: game.start_time,
      description: titleFor(game),
      kind: "duke_game",
      opponent: game.opponent,
    });

    const eligible = (opponentGamesByOpponent[game.opponent] ?? [])
      .filter((g) => g.date < game.date)
      .sort((a, b) => a.date.localeCompare(b.date));
    eligible.forEach((g, i) => {
      pushRow(idx, {
        date: g.date,
        time: g.time,
        description: g.label,
        kind: "opponent_game",
        opponent: game.opponent,
      });
      const isFinal = i === eligible.length - 1;
      pushRow(idx, {
        date: g.date,
        time: null,
        description: `${game.opponent} folder ${isFinal ? "final update" : "update"} due`,
        kind: isFinal ? "folder_final_update" : "folder_update",
        opponent: game.opponent,
        done: isFinal
          ? doneKeys.has(`${game.date}|${game.opponent}|select_clips`)
          : undefined,
      });
    });
    if (eligible.length > 0) {
      const finalDue = eligible[eligible.length - 1].date;
      pushRow(idx, {
        date: addDays(finalDue, 1),
        time: null,
        description: `${game.opponent} folder printed and ready`,
        kind: "folder_print",
        opponent: game.opponent,
      });
    }

    // This game's own folder's ready-for-handoff date is timed off the
    // PRECEDING game, so it belongs in that game's section, not this one.
    const handoffDue = folderHandoffDueDate(previousInfo);
    if (handoffDue && previous) {
      pushRow(idx - 1, {
        date: handoffDue,
        time: null,
        description: `${game.opponent} folder ready for handoff (${previous.opponent} tip)`,
        kind: "folder_handoff",
        opponent: game.opponent,
        done: doneKeys.has(`${game.date}|${game.opponent}|folder_handoff`),
      });
    }
  });

  const sections: FolderScheduleSection[] = [];
  games.forEach((game, idx) => {
    const rows = (rowsByIdx.get(idx) ?? [])
      .filter((r) => r.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (rows.length === 0) return;
    const previous = idx > 0 ? games[idx - 1] : null;
    const next = idx + 1 < games.length ? games[idx + 1] : null;
    sections.push({
      afterOpponent: previous ? previous.opponent : null,
      nextOpponent: game.opponent,
      inTwoGamesOpponent: next ? next.opponent : null,
      rows,
    });
  });

  return sections;
}
