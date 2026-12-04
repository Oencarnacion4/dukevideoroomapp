import type {
  HomeAway,
  Profile,
  SessionType,
  Shift,
  ShiftStatus,
  TimeEntry,
} from "@/lib/types";
import { toMinutes } from "./time";

/** The three jobs covered per game — reuses the existing (previously unused) shifts.camera_role field. */
export const GAME_ROLES = ["Minutes", "Stats", "Offense-Defense"] as const;

/**
 * Roles an admin can hand-assign on top of the three above — not auto-created
 * by the season importer, just available when manually adding or relabeling
 * someone on a game (e.g. a shadow assignment some games need and others don't).
 */
export const ASSIGNABLE_GAME_ROLES = [...GAME_ROLES, "Shadow"] as const;

/**
 * Power 5 (-equivalent) opponents on the 2026-27 schedule, as of when this
 * was put together — every ACC opponent, the other major-conference
 * non-conference games, and UConn/Washington State/Gonzaga by request even
 * though none of those three is in one of the five conferences. This is a
 * one-time read of the actual schedule, not a live conference lookup (the
 * app doesn't track conference membership) — update this set by hand if the
 * schedule changes or next season's opponents are different.
 */
export const POWER5_OPPONENTS = new Set([
  // ACC
  "Georgia Tech",
  "California",
  "Syracuse",
  "Pittsburgh",
  "Stanford",
  "Boston College",
  "Wake Forest",
  "Notre Dame",
  "Clemson",
  "Miami",
  "Virginia",
  "SMU",
  "North Carolina",
  "Florida State",
  "Louisville",
  "NC State",
  // Other major-conference non-conference games
  "Michigan State",
  "Illinois",
  "Florida",
  "Georgia",
  "Texas Tech",
  // Included by request, despite not being in one of the five conferences
  "UConn",
  "Washington State",
  "Gonzaga",
]);

export function isPower5Opponent(opponent: string): boolean {
  return POWER5_OPPONENTS.has(opponent);
}

/** Claiming a game that would put you this many (or more) ahead of whoever's claimed the fewest triggers a confirm step. */
export const GAME_SIGNUP_GAP_WARNING = 2;

export const DEFAULT_GAME_TIME = "7:00 PM";

export interface ParsedGame {
  date: string; // YYYY-MM-DD
  opponent: string;
  homeAway: HomeAway;
  venue: string;
  startLabel: string;
  timeIsPlaceholder: boolean;
}

export interface ParseError {
  line: number;
  text: string;
  reason: string;
}

function parseDate(raw: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (iso) return raw;
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(raw);
  if (slash) {
    const [, mStr, dStr, yStr] = slash;
    const year = yStr.length === 2 ? Number(`20${yStr}`) : Number(yStr);
    const month = Number(mStr);
    const day = Number(dStr);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return null;
}

function parseHomeAway(raw: string): HomeAway | null {
  const v = raw.trim().toLowerCase();
  if (v === "home" || v === "h") return "home";
  if (v === "away" || v === "a") return "away";
  if (v === "neutral" || v === "n") return "neutral";
  return null;
}

/**
 * Parses pasted season-schedule lines of the form
 * "Date, Opponent, Home/Away/Neutral, Venue, Time" — Venue and Time are
 * optional (Venue defaults by home/away, Time defaults to DEFAULT_GAME_TIME
 * and is flagged so the preview can call it out as a placeholder).
 *
 * Only the first three fields are split strictly on commas. Everything
 * after that is treated as "venue[, time]" rather than two more
 * comma-separated fields, since a real venue like "Lawrence, KS" or
 * "New York, NY" legitimately contains its own comma — splitting on every
 * comma would otherwise shear the state abbreviation off into the time
 * field and misparse the line.
 */
export function parseGameSchedule(text: string): {
  games: ParsedGame[];
  errors: ParseError[];
} {
  const games: ParsedGame[] = [];
  const errors: ParseError[] = [];

  const lines = text.split("\n");
  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line) return;

    const commaIndexes: number[] = [];
    for (
      let pos = line.indexOf(",");
      pos !== -1 && commaIndexes.length < 3;
      pos = line.indexOf(",", pos + 1)
    ) {
      commaIndexes.push(pos);
    }
    const [firstComma, secondComma, thirdComma] = commaIndexes;

    const dateRaw = firstComma === undefined ? line : line.slice(0, firstComma);
    const opponentRaw =
      firstComma === undefined
        ? ""
        : line.slice(firstComma + 1, secondComma ?? line.length);
    const homeAwayRaw =
      secondComma === undefined
        ? ""
        : line.slice(secondComma + 1, thirdComma ?? line.length);
    const rest =
      thirdComma === undefined ? "" : line.slice(thirdComma + 1).trim();

    const date = parseDate(dateRaw.trim());
    if (!date) {
      errors.push({
        line: i + 1,
        text: line,
        reason: "Couldn't read the date — use M/D/YYYY or YYYY-MM-DD.",
      });
      return;
    }

    const opponent = opponentRaw.trim();
    if (!opponent) {
      errors.push({ line: i + 1, text: line, reason: "Missing opponent." });
      return;
    }

    const homeAway = parseHomeAway(homeAwayRaw.trim());
    if (!homeAway) {
      errors.push({
        line: i + 1,
        text: line,
        reason: "Third field needs to be home, away, or neutral.",
      });
      return;
    }

    // The trailing chunk after the last comma in "rest" is the time if it
    // reads as one — otherwise the whole remainder is just the venue.
    let venueRaw = rest;
    let timeRaw = "";
    const lastComma = rest.lastIndexOf(",");
    if (lastComma !== -1) {
      const tail = rest.slice(lastComma + 1).trim();
      if (toMinutes(tail) != null) {
        timeRaw = tail;
        venueRaw = rest.slice(0, lastComma).trim();
      }
    } else if (toMinutes(rest) != null) {
      timeRaw = rest;
      venueRaw = "";
    }

    const venue =
      venueRaw || (homeAway === "home" ? "Cameron Indoor Stadium" : "TBD");

    const timeIsPlaceholder = !timeRaw;
    const startLabel = timeIsPlaceholder ? DEFAULT_GAME_TIME : timeRaw;
    if (toMinutes(startLabel) == null) {
      errors.push({
        line: i + 1,
        text: line,
        reason: `Couldn't read the time "${timeRaw}" — use "7:00 PM" style.`,
      });
      return;
    }

    games.push({
      date,
      opponent,
      homeAway,
      venue,
      startLabel,
      timeIsPlaceholder,
    });
  });

  return { games, errors };
}

export interface GameSummary {
  date: string;
  opponent: string;
  home_away: HomeAway | null;
  location: string;
  /** Postgres "HH:MM:SS" tip time — used to compute when the folder needs to be ready for handoff before this game. */
  start_time: string | null;
}

/** One row per distinct (date, opponent) — each game has 3 role shift rows sharing those. */
export function distinctGames(
  shifts: Pick<
    Shift,
    "date" | "opponent" | "home_away" | "location" | "start_time"
  >[],
): GameSummary[] {
  const map = new Map<string, GameSummary>();
  for (const s of shifts) {
    if (!s.opponent) continue;
    const key = `${s.date}|${s.opponent}`;
    if (!map.has(key)) {
      map.set(key, {
        date: s.date,
        opponent: s.opponent,
        home_away: s.home_away,
        location: s.location,
        start_time: s.start_time,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export interface GameStat {
  profileId: string;
  /**
   * Assigned to a game-day role, whether or not they've tapped Accept yet —
   * used for the sign-up fairness nudge. Doesn't count a slot they declined
   * or tried to swap away.
   */
  claimed: number;
  /** Actually clocked in for, verified via a linked, approved time entry — the trustworthy season total. */
  worked: number;
}

/** Per-person claimed/worked counts across every game shift (any role) in the season. */
export function computeGameStats(
  gameShifts: Pick<Shift, "id" | "status" | "assignee_id">[],
  timeEntries: Pick<TimeEntry, "profile_id" | "status" | "shift_id">[] = [],
): Record<string, GameStat> {
  const stats: Record<string, GameStat> = {};
  const get = (id: string) =>
    (stats[id] ??= { profileId: id, claimed: 0, worked: 0 });

  for (const s of gameShifts) {
    if ((s.status === "accepted" || s.status === "pending") && s.assignee_id)
      get(s.assignee_id).claimed += 1;
  }

  const gameShiftIds = new Set(gameShifts.map((s) => s.id));
  const counted = new Set<string>();
  for (const e of timeEntries) {
    if (e.status !== "approved" || !e.shift_id || !gameShiftIds.has(e.shift_id))
      continue;
    const key = `${e.profile_id}:${e.shift_id}`;
    if (counted.has(key)) continue;
    counted.add(key);
    get(e.profile_id).worked += 1;
  }

  return stats;
}

export interface GameRosterEntry {
  name: string;
  status: ShiftStatus;
}

export interface GameRosterRow {
  date: string;
  opponent: string;
  homeAway: HomeAway | null;
  location: string;
  /** Same length/order as the `roles` array returned alongside these rows — one slot per role. */
  cells: GameRosterEntry[][];
}

/**
 * One row per game, one column per role actually used this season (so a
 * Shadow column only shows up once someone's been assigned one) — a single
 * screen to audit who's on what, instead of opening every game in Game Prep
 * one at a time.
 */
export function gamesRoster(
  gameShifts: Pick<
    Shift,
    | "date"
    | "opponent"
    | "home_away"
    | "location"
    | "camera_role"
    | "assignee_id"
    | "status"
  >[],
  crew: Pick<Profile, "id" | "full_name">[],
): { roles: string[]; rows: GameRosterRow[] } {
  const nameById = new Map(crew.map((c) => [c.id, c.full_name]));
  const roles = ASSIGNABLE_GAME_ROLES.filter((role) =>
    gameShifts.some((s) => s.camera_role === role),
  );

  const games = new Map<
    string,
    {
      date: string;
      opponent: string;
      homeAway: HomeAway | null;
      location: string;
    }
  >();
  for (const s of gameShifts) {
    if (!s.opponent) continue;
    const key = `${s.date}|${s.opponent}`;
    if (!games.has(key))
      games.set(key, {
        date: s.date,
        opponent: s.opponent,
        homeAway: s.home_away,
        location: s.location,
      });
  }

  const rows = Array.from(games.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((g) => ({
      date: g.date,
      opponent: g.opponent,
      homeAway: g.homeAway,
      location: g.location,
      cells: roles.map((role) =>
        gameShifts
          .filter(
            (s) =>
              s.date === g.date &&
              s.opponent === g.opponent &&
              s.camera_role === role &&
              s.assignee_id,
          )
          .map((s) => ({
            name: nameById.get(s.assignee_id!) ?? "Unknown",
            status: s.status,
          })),
      ),
    }));

  return { roles, rows };
}

/**
 * Null if claiming is unremarkable. Otherwise a message for a confirm step —
 * claiming is never blocked outright, just made to require a second tap once
 * someone's noticeably ahead of whoever's claimed the fewest games.
 */
export function gameClaimWarning(
  stats: Record<string, GameStat>,
  claimantId: string,
  eligibleProfileIds: string[],
): string | null {
  const counts = eligibleProfileIds.map((id) => stats[id]?.claimed ?? 0);
  const min = counts.length > 0 ? Math.min(...counts) : 0;
  const mine = stats[claimantId]?.claimed ?? 0;
  if (mine + 1 - min < GAME_SIGNUP_GAP_WARNING) return null;
  return `You've already signed up for ${mine} game${mine === 1 ? "" : "s"} this season — others are still at ${min}. Claim this one too?`;
}

/** "vs. North Carolina" / "at Georgia Tech" / "North Carolina (neutral)" — falls back to the session type for non-games. */
export function gameTitle(shift: {
  session_type: SessionType;
  opponent: string | null;
  home_away: HomeAway | null;
}): string {
  if (!shift.opponent) return shift.session_type;
  if (shift.home_away === "away") return `at ${shift.opponent}`;
  if (shift.home_away === "neutral") return `${shift.opponent} (neutral)`;
  return `vs. ${shift.opponent}`;
}
