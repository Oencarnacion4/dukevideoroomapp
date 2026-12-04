import { isPower5Opponent } from "./games";
import { addDays, daysBetween } from "./time";

export type GamePrepItemKey =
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

/** The fixed scouting checklist, ported from the "OPPONENT SCOUTING UPDATE" memo. */
export const GAME_PREP_ITEMS: GamePrepItemDef[] = [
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
 * Same as gamePrepItemsFor, but when we know the opponent's own schedule,
 * Select clips is re-pointed at their actual last game before our tip
 * instead of the fixed "4 days before" guess — that's the game the clips
 * are supposed to be cut from.
 */
export function gamePrepItemsForGame(
  opponent: string,
  gameDate: string,
  opponentGames: OpponentGame[],
): GamePrepItemDef[] {
  const items = gamePrepItemsFor(opponent);
  const last = lastOpponentGameBefore(opponentGames, gameDate);
  if (!last) return items;
  return items.map((item) =>
    item.key === "select_clips"
      ? {
          ...item,
          dueDaysBefore: daysBetween(last.date, gameDate),
          dueNote: `Due the night of their ${last.label}`,
        }
      : item,
  );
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
