import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAllProfiles, getCurrentProfile } from "@/lib/data/profiles";
import { listGameShifts } from "@/lib/data/shifts";
import { gamesRoster, type GameRosterRow } from "@/lib/domain/games";
import { shiftStatusMeta } from "@/lib/domain/shift-view";
import { formatShortDate } from "@/lib/domain/time";
import { OverlayHeader } from "@/components/chrome/OverlayHeader";

/** Short enough to keep every role column on one phone screen at once. */
function shortRoleLabel(role: string): string {
  if (role === "Offense-Defense") return "O-D";
  return role;
}

export default async function GamesRosterPage() {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile || (profile.role !== "lead" && profile.role !== "staff"))
    redirect("/schedule/games");

  const [crew, gameShifts] = await Promise.all([
    getAllProfiles(supabase),
    listGameShifts(supabase),
  ]);
  const { roles, rows } = gamesRoster(gameShifts, crew);
  const today = new Date().toISOString().slice(0, 10);
  const played = rows.filter((r) => r.date < today);
  const upcoming = rows.filter((r) => r.date >= today);

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-(--color-bg)">
      <OverlayHeader eyebrow="Schedule" title="Game roster" />
      <div className="flex flex-1 flex-col gap-4 p-4 pb-24">
        <p className="text-[13px] text-(--color-text-62)">
          Every game this season and who&apos;s assigned to each role — for
          checking the numbers at a glance instead of opening each one.
        </p>

        {rows.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-(--color-text-50)">
            No games on the schedule yet.
          </p>
        ) : (
          <>
            <RosterTable
              title="Played"
              rows={played}
              roles={roles}
              emptyLabel="No games played yet."
            />
            <RosterTable
              title="Upcoming"
              rows={upcoming}
              roles={roles}
              emptyLabel="Nothing left on the schedule."
            />
          </>
        )}

        <Link
          href="/schedule/games"
          className="text-center text-[13px] font-medium text-(--color-accent-700)"
        >
          Back to leaderboard
        </Link>
      </div>
    </div>
  );
}

function RosterTable({
  title,
  rows,
  roles,
  emptyLabel,
}: {
  title: string;
  rows: GameRosterRow[];
  roles: string[];
  emptyLabel: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-(--color-text-55)">
        {title}
      </p>
      {rows.length === 0 ? (
        <p className="text-[13px] text-(--color-text-50)">{emptyLabel}</p>
      ) : (
        // table-fixed + no whitespace-nowrap: long names wrap instead of
        // pushing the table wider than the screen, so the whole thing — every
        // role column included — fits in one screenshot with no horizontal
        // scrolling or cropping needed.
        <table className="w-full table-fixed border-collapse border border-(--color-divider) text-[10.5px]">
          <colgroup>
            <col className="w-[26%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-(--color-divider) text-left">
              <th className="p-1 font-medium text-(--color-text-55)">Game</th>
              {roles.map((role) => (
                <th
                  key={role}
                  className="p-1 font-medium text-(--color-text-55)"
                >
                  {shortRoleLabel(role)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={`${row.date}|${row.opponent}`}
                className="border-b border-(--color-divider) last:border-b-0"
              >
                <td className="p-1 align-top">
                  <span className="block font-medium break-words">
                    {row.homeAway === "home"
                      ? "vs. "
                      : row.homeAway === "away"
                        ? "at "
                        : ""}
                    {row.opponent}
                  </span>
                  <span className="block text-(--color-text-50)">
                    {formatShortDate(row.date)}
                  </span>
                </td>
                {row.cells.map((entries, i) => (
                  <td key={roles[i]} className="p-1 align-top">
                    {entries.length === 0 && (
                      <span className="text-(--color-text-50)">—</span>
                    )}
                    {entries.map((entry, j) => {
                      const meta = shiftStatusMeta(entry.status);
                      return (
                        <span key={j} className="block break-words">
                          {entry.name}
                          {entry.status !== "accepted" && (
                            <span className="text-(--color-text-50)">
                              {" "}
                              ({meta.label})
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
