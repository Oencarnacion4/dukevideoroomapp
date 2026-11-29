import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAllProfiles, getCurrentProfile } from "@/lib/data/profiles";
import { listGameShifts } from "@/lib/data/shifts";
import { gamesRoster, type GameRosterRow } from "@/lib/domain/games";
import { shiftStatusMeta } from "@/lib/domain/shift-view";
import { formatShortDate } from "@/lib/domain/time";
import { OverlayHeader } from "@/components/chrome/OverlayHeader";
import { Card } from "@/components/ui/Card";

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
            <RosterSection
              title="Played"
              rows={played}
              roles={roles}
              emptyLabel="No games played yet."
            />
            <RosterSection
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

function RosterSection({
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
    <div className="flex flex-col gap-2">
      <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-(--color-text-55)">
        {title}
      </p>
      {rows.length === 0 ? (
        <p className="text-[13px] text-(--color-text-50)">{emptyLabel}</p>
      ) : (
        rows.map((row) => (
          <Card
            key={`${row.date}|${row.opponent}`}
            blueprint
            className="flex flex-col gap-2 p-3.5"
          >
            <div>
              <h3 className="font-(family-name:--font-heading) text-[15px] font-semibold">
                {row.homeAway === "home"
                  ? "vs. "
                  : row.homeAway === "away"
                    ? "at "
                    : ""}
                {row.opponent}
              </h3>
              <p className="text-[11.5px] text-(--color-text-50)">
                {formatShortDate(row.date)} · {row.location}
              </p>
            </div>
            <div className="flex flex-col gap-1.5 border-t border-(--color-divider) pt-2">
              {roles.map((role, i) => {
                const entries = row.cells[i];
                return (
                  <div
                    key={role}
                    className="flex items-start justify-between gap-3 text-[12.5px]"
                  >
                    <span className="shrink-0 font-medium text-(--color-text-55)">
                      {role}
                    </span>
                    <span className="text-right">
                      {entries.length === 0 ? (
                        <span className="text-(--color-text-50)">—</span>
                      ) : (
                        entries.map((entry, j) => {
                          const meta = shiftStatusMeta(entry.status);
                          return (
                            <span key={j} className="block">
                              {entry.name}
                              {entry.status !== "accepted" && (
                                <span className="text-(--color-text-50)">
                                  {" "}
                                  ({meta.label})
                                </span>
                              )}
                            </span>
                          );
                        })
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
