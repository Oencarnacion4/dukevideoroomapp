/**
 * Parses the "Duke Basketball Folder Master Schedule" JSON (the same format
 * the intern's folder-tracker prototype reads) into opponent-games rows —
 * every opponent's OWN game, before they face Duke. We don't need the
 * FOLDER READY/UPDATE DUE/PRINTED rows (our own rules in game-prep.ts
 * recompute those from the raw games) or the DUKE rows (already in our
 * shifts table from the season importer) — just the games.
 */

export interface ParsedOpponentGame {
  opponent: string;
  date: string;
  time: string | null;
  label: string;
}

export interface FolderScheduleParseResult {
  games: ParsedOpponentGame[];
  errors: string[];
}

const MONNUM: Record<string, number> = {
  Jan: 1,
  Feb: 2,
  Mar: 3,
  Apr: 4,
  May: 5,
  Jun: 6,
  Jul: 7,
  Aug: 8,
  Sep: 9,
  Oct: 10,
  Nov: 11,
  Dec: 12,
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** "Tue, Dec 1" -> "2026-12-01" — Dec is 2026, everything else (Jan/Feb/Mar) is 2027, matching this season. */
function parseDateLabel(label: string): string | null {
  const m = /^\w{3}, (\w{3}) (\d{1,2})$/.exec(label);
  if (!m) return null;
  const mon = MONNUM[m[1]];
  if (!mon) return null;
  const year = mon === 12 ? 2026 : 2027;
  return `${year}-${pad(mon)}-${pad(+m[2])}`;
}

/** "7:00 PM" -> "19:00"; "Morning"/"That night"/"By departure"/"TBD" -> null (no clock time, just a day). */
function parseTimeLabel(label: string): string | null {
  const m = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(label);
  if (!m) return null;
  let h = +m[1] % 12;
  if (m[3] === "PM") h += 12;
  return `${pad(h)}:${m[2]}`;
}

interface ScheduleStage {
  stage: string;
  next: string | null;
  in_two_games: string | null;
  rows: [string, string, string][];
}

interface ScheduleSnapshot {
  stages: ScheduleStage[];
}

export function parseFolderSchedule(raw: string): FolderScheduleParseResult {
  let snap: ScheduleSnapshot;
  try {
    snap = JSON.parse(raw);
  } catch {
    return {
      games: [],
      errors: [
        "That's not valid JSON — paste the whole schedule-2026-27.json file.",
      ],
    };
  }
  if (!Array.isArray(snap.stages)) {
    return {
      games: [],
      errors: ['Expected a "stages" array — is this the right file?'],
    };
  }

  // Every opponent Duke actually plays this season, so we know which named
  // team in a game row is "ours" (vs. some third team we don't track).
  const knownOpponents = new Set<string>();
  for (const stage of snap.stages) {
    if (stage.next) knownOpponents.add(stage.next);
    if (stage.in_two_games) knownOpponents.add(stage.in_two_games);
  }

  const games: ParsedOpponentGame[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  snap.stages.forEach((stage, si) => {
    stage.rows.forEach(([dateLabel, text, timeLabel], ri) => {
      if (text.startsWith("DUKE ")) return; // our own games — already in shifts
      if (/ FOLDER /.test(text)) return; // precomputed deadlines — we recompute these ourselves

      const m = /^(.+?) (vs\.|at) (.+?)(?: \((most recent game)\))?$/.exec(
        text,
      );
      if (!m) {
        errors.push(`Unrecognized row at stage ${si} row ${ri}: "${text}"`);
        return;
      }
      const date = parseDateLabel(dateLabel);
      if (!date) {
        errors.push(`Unreadable date "${dateLabel}" for "${text}"`);
        return;
      }
      const time = parseTimeLabel(timeLabel);
      const [, subject, , other] = m;

      // A game can affect two folders at once (e.g. "Clemson at Miami" is
      // both Clemson's own game and Miami's) — add it under each opponent
      // it actually belongs to, not just whichever team is named first.
      for (const opponent of [subject, other]) {
        if (!knownOpponents.has(opponent)) continue;
        const key = `${opponent}|${date}|${text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        games.push({ opponent, date, time, label: text });
      }
    });
  });

  return { games, errors };
}
