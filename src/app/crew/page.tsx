import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAllProfiles, getCurrentProfile } from "@/lib/data/profiles";
import { listShifts, listGameShifts } from "@/lib/data/shifts";
import { listAllAvailability } from "@/lib/data/availability";
import { getWeekStart } from "@/lib/domain/time";
import { initialsFor } from "@/lib/domain/shift-view";
import { computeGameStats } from "@/lib/domain/games";
import { worksShifts } from "@/lib/domain/roles";
import { OverlayHeader } from "@/components/chrome/OverlayHeader";
import { Tag } from "@/components/ui/Tag";
import { buttonClasses } from "@/components/ui/Button";
import { AddRosterForm } from "@/components/crew/AddRosterForm";
import { RemoveCrewButton } from "@/components/crew/RemoveCrewButton";

export default async function CrewPage() {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile || (profile.role !== "lead" && profile.role !== "staff"))
    redirect("/today");

  const weekStart = getWeekStart();
  const [crew, shifts, availability, gameShifts] = await Promise.all([
    getAllProfiles(supabase),
    listShifts(supabase, weekStart),
    listAllAvailability(supabase),
    listGameShifts(supabase),
  ]);
  const gameStats = computeGameStats(gameShifts);

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-(--color-bg)">
      <OverlayHeader eyebrow="Roster" title="The crew" variant="close" />
      <div className="flex flex-1 flex-col gap-4 p-4 pb-24">
        <p className="text-[13px] text-(--color-text-62)">
          Add names now, no email needed. When someone signs up with that name,
          their account attaches to this roster entry — shifts, hours and
          classes already waiting.
        </p>
        <div className="flex gap-2">
          {profile.role !== "staff" && (
            <Link
              href={`/crew/${profile.id}/classes`}
              className={buttonClasses("secondary", true, "text-[13px]")}
            >
              My class schedule
            </Link>
          )}
          <Link
            href="/crew/calendar"
            className={buttonClasses("secondary", true, "text-[13px]")}
          >
            Who&apos;s busy &amp; coming in
          </Link>
        </div>

        <div className="flex flex-col">
          {crew.map((c) => {
            const shiftCount = shifts.filter(
              (s) => s.assignee_id === c.id,
            ).length;
            const blockCount = availability.filter(
              (a) => a.profile_id === c.id,
            ).length;
            const stat = gameStats[c.id];
            return (
              <div
                key={c.id}
                className="flex items-center gap-3 border-b border-(--color-divider) py-3 last:border-b-0"
              >
                <Link
                  href={`/crew/${c.id}/classes`}
                  className="flex flex-1 items-center gap-3"
                >
                  <span className="flex h-7 w-7 items-center justify-center bg-(--color-accent-100) font-(family-name:--font-heading) text-[11px] text-(--color-accent-800)">
                    {initialsFor(c.full_name)}
                  </span>
                  <div className="flex-1">
                    <p className="text-[14px] font-medium">{c.full_name}</p>
                    <p className="text-[12px] text-(--color-text-50)">
                      {c.email ?? "no email yet"}
                    </p>
                    <p className="text-[11px] text-(--color-text-50)">
                      {shiftCount} shift{shiftCount === 1 ? "" : "s"} this week
                      · {blockCount} block
                      {blockCount === 1 ? "" : "s"} on file
                    </p>
                    {worksShifts(c.role) && (
                      <p className="text-[11px] text-(--color-text-50)">
                        Games: {stat?.claimed ?? 0} assigned
                      </p>
                    )}
                  </div>
                </Link>
                <div className="flex flex-col items-end gap-1.5">
                  <Tag variant={c.auth_user_id ? "accent" : "outline"}>
                    {c.auth_user_id ? "Registered" : "Invite pending"}
                  </Tag>
                  {c.id !== profile.id && (
                    <RemoveCrewButton profileId={c.id} fullName={c.full_name} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="fixed right-0 bottom-0 left-0 mx-auto max-w-[480px] border-t border-(--color-divider) bg-(--color-bg) p-4">
        <AddRosterForm />
      </div>
    </div>
  );
}
