import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAllProfiles, getCurrentProfile } from "@/lib/data/profiles";
import { listGameShifts } from "@/lib/data/shifts";
import { gamesRoster } from "@/lib/domain/games";
import { shiftStatusMeta } from "@/lib/domain/shift-view";
import { formatShortDate } from "@/lib/domain/time";
import { OverlayHeader } from "@/components/chrome/OverlayHeader";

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

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-(--color-bg)">
      <OverlayHeader eyebrow="Schedule" title="Game roster" />
      <div className="flex flex-1 flex-col gap-3 p-4 pb-24">
        <p className="text-[13px] text-(--color-text-62)">
          Every game this season and who&apos;s assigned to each role — for
          checking the numbers at a glance instead of opening each one.
        </p>

        {rows.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-(--color-text-50)">
            No games on the schedule yet.
          </p>
        ) : (
          <div className="overflow-x-auto border border-(--color-divider)">
            <table className="w-full min-w-max border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-(--color-divider) text-left">
                  <th className="p-2 font-medium text-(--color-text-55)">
                    Date
                  </th>
                  <th className="p-2 font-medium text-(--color-text-55)">
                    Opponent
                  </th>
                  {roles.map((role) => (
                    <th
                      key={role}
                      className="p-2 font-medium text-(--color-text-55) whitespace-nowrap"
                    >
                      {role}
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
                    <td className="p-2 whitespace-nowrap align-top">
                      {formatShortDate(row.date)}
                    </td>
                    <td className="p-2 whitespace-nowrap align-top">
                      {row.homeAway === "home"
                        ? "vs. "
                        : row.homeAway === "away"
                          ? "at "
                          : ""}
                      {row.opponent}
                    </td>
                    {row.cells.map((entries, i) => (
                      <td key={roles[i]} className="p-2 align-top">
                        {entries.length === 0 && (
                          <span className="text-(--color-text-50)">—</span>
                        )}
                        {entries.map((entry, j) => {
                          const meta = shiftStatusMeta(entry.status);
                          return (
                            <div key={j} className="whitespace-nowrap">
                              {entry.name}
                              {entry.status !== "accepted" && (
                                <span className="ml-1 text-(--color-text-50)">
                                  ({meta.label})
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
