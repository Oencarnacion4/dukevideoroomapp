"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/data/profiles";
import {
  claimShift,
  createShift,
  createSwapRequest,
  deleteShift,
  listGameShifts,
  proposeShift,
  respondToShift,
  setShiftNote,
  updateShift,
  updateShiftCameraRole,
} from "@/lib/data/shifts";
import { getAllProfiles } from "@/lib/data/profiles";
import { listAllTimeEntries } from "@/lib/data/time-entries";
import { notify } from "@/lib/data/notifications";
import { labelToPgTime } from "@/lib/domain/time";
import { worksShifts } from "@/lib/domain/roles";
import { computeGameStats, gameClaimWarning } from "@/lib/domain/games";
import type { DayOfWeek, SessionType } from "@/lib/types";

function revalidateSchedule() {
  revalidatePath("/today");
  revalidatePath("/schedule");
  revalidatePath("/schedule/games");
  revalidatePath("/schedule/games/roster");
}

export async function acceptShiftAction(shiftId: string): Promise<void> {
  const supabase = await createClient();
  await respondToShift(supabase, shiftId, { status: "accepted" });
  revalidateSchedule();
}

export async function declineShiftAction(shiftId: string): Promise<void> {
  const supabase = await createClient();
  await respondToShift(supabase, shiftId, { status: "declined" });
  revalidateSchedule();
}

/**
 * Claiming a Game shift checks the season-wide sign-up balance first — if
 * it'd put the claimant notably ahead of whoever's claimed the fewest, it
 * comes back asking for a second tap (`confirmed: true`) instead of
 * claiming immediately. Never a hard block, and every other session type
 * skips the check entirely.
 */
export async function claimShiftAction(
  shiftId: string,
  confirmed = false,
): Promise<{ needsConfirm?: boolean; warningMessage?: string }> {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile) throw new Error("Not signed in");

  if (!confirmed) {
    const { data: target } = await supabase
      .from("shifts")
      .select("session_type")
      .eq("id", shiftId)
      .maybeSingle();
    if (target?.session_type === "Game") {
      const [gameShifts, timeEntries, crew] = await Promise.all([
        listGameShifts(supabase),
        listAllTimeEntries(supabase),
        getAllProfiles(supabase),
      ]);
      const stats = computeGameStats(gameShifts, timeEntries);
      const eligibleIds = crew
        .filter((c) => worksShifts(c.role))
        .map((c) => c.id);
      const warningMessage = gameClaimWarning(stats, profile.id, eligibleIds);
      if (warningMessage) return { needsConfirm: true, warningMessage };
    }
  }

  await claimShift(supabase, shiftId, profile.id);
  revalidateSchedule();
  return {};
}

export async function assignShiftAction(
  shiftId: string,
  assigneeId: string,
  title: string,
  body: string,
): Promise<void> {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile || (profile.role !== "lead" && profile.role !== "staff"))
    throw new Error("Not allowed");
  await respondToShift(supabase, shiftId, {
    status: "pending",
    assignee_id: assigneeId,
  });
  await notify(supabase, assigneeId, title, body);
  revalidateSchedule();
}

export async function addCoverAction(input: {
  day: DayOfWeek;
  date: string;
  startLabel: string;
  endLabel: string | null;
  session: SessionType;
  cameraRole: string | null;
  location: string;
  note: string | null;
  assigneeId: string;
  /** Game shifts only — without these, the new row doesn't carry the same game identity as its siblings. */
  opponent?: string | null;
  homeAway?: "home" | "away" | "neutral" | null;
}): Promise<void> {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile || (profile.role !== "lead" && profile.role !== "staff"))
    throw new Error("Not allowed");

  await createShift(supabase, {
    day_of_week: input.day,
    date: input.date,
    start_time: labelToPgTime(input.startLabel),
    end_time: input.endLabel ? labelToPgTime(input.endLabel) : null,
    session_type: input.session,
    camera_role: input.cameraRole,
    location: input.location,
    assignee_id: input.assigneeId,
    note: input.note,
    created_by: profile.id,
    opponent: input.opponent,
    home_away: input.homeAway,
  });

  await notify(
    supabase,
    input.assigneeId,
    `New shift: ${input.session}`,
    `${input.day} ${input.startLabel} · ${input.location}`,
  );
  revalidateSchedule();
}

export async function proposeSwapAction(
  shiftId: string,
  toProfileId: string,
  shiftSummary: string,
): Promise<void> {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile) throw new Error("Not signed in");

  await createSwapRequest(supabase, {
    shift_id: shiftId,
    from_profile: profile.id,
    to_profile: toProfileId,
  });
  await notify(
    supabase,
    toProfileId,
    `${profile.full_name} asked you to cover a shift`,
    shiftSummary,
  );
  revalidateSchedule();
}

export async function deleteShiftAction(shiftId: string): Promise<void> {
  const supabase = await createClient();
  await deleteShift(supabase, shiftId);
  revalidateSchedule();
}

/** Deletes every shift row in a group at once — e.g. when the whole slot was posted at the wrong time. */
export async function deleteShiftGroupAction(
  shiftIds: string[],
): Promise<void> {
  const supabase = await createClient();
  for (const id of shiftIds) {
    await deleteShift(supabase, id);
  }
  revalidateSchedule();
}

export async function saveShiftNoteAction(
  shiftId: string,
  note: string,
): Promise<void> {
  const supabase = await createClient();
  await setShiftNote(supabase, shiftId, note.trim() || null);
  revalidateSchedule();
}

/** Admin-only fix for one row's camera role — see updateShiftCameraRole. */
export async function updateShiftRoleAction(
  shiftId: string,
  cameraRole: string,
): Promise<{ error?: string }> {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile || (profile.role !== "lead" && profile.role !== "staff"))
    return { error: "Not allowed." };
  await updateShiftCameraRole(supabase, shiftId, cameraRole);
  revalidateSchedule();
  return {};
}

/**
 * Fixes a shift's day/time/session/location — e.g. the whole slot was
 * posted for the wrong time — without deleting and recreating it, so
 * whoever already accepted or declined keeps that response. A shift
 * "slot" on the schedule can be several rows (one per person covering
 * it, plus maybe an open one); this updates every row in the group at
 * once so the practice moves for everyone together, and notifies each
 * assignee since the details they responded to just changed under them.
 */
export async function updateShiftGroupAction(
  shifts: { id: string; assigneeId: string | null }[],
  input: {
    day: DayOfWeek;
    date: string;
    startLabel: string;
    endLabel: string | null;
    session: SessionType;
    cameraRole: string | null;
    location: string;
  },
): Promise<{ error?: string }> {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile || (profile.role !== "lead" && profile.role !== "staff"))
    return { error: "Not allowed." };

  const patch = {
    day_of_week: input.day,
    date: input.date,
    start_time: labelToPgTime(input.startLabel),
    end_time: input.endLabel ? labelToPgTime(input.endLabel) : null,
    session_type: input.session,
    camera_role: input.cameraRole,
    location: input.location,
  };

  for (const s of shifts) {
    await updateShift(supabase, s.id, patch);
    if (s.assigneeId) {
      await notify(
        supabase,
        s.assigneeId,
        `Shift time updated: ${input.session}`,
        `Now ${input.day} ${input.startLabel} · ${input.location}`,
      );
    }
  }

  revalidateSchedule();
  return {};
}

export async function proposeShiftAction(input: {
  day: DayOfWeek;
  date: string;
  weekStart: string;
  startLabel: string;
  endLabel: string | null;
  location: string;
  note: string | null;
}): Promise<void> {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile || !worksShifts(profile.role)) throw new Error("Not allowed");

  await proposeShift(supabase, {
    day_of_week: input.day,
    date: input.date,
    start_time: labelToPgTime(input.startLabel),
    end_time: input.endLabel ? labelToPgTime(input.endLabel) : null,
    location: input.location,
    note: input.note,
    profile_id: profile.id,
  });

  const allProfiles = await getAllProfiles(supabase);
  const admins = allProfiles.filter(
    (p) => p.id !== profile.id && (p.role === "lead" || p.role === "staff"),
  );
  for (const admin of admins) {
    await notify(
      supabase,
      admin.id,
      `${profile.full_name} proposed extra time`,
      `${input.day} ${input.startLabel} · ${input.location} — needs your approval`,
    );
  }
  revalidateSchedule();
  redirect(`/schedule?week=${input.weekStart}`);
}

export async function approveProposedShiftAction(
  shiftId: string,
  assigneeId: string,
  shiftSummary: string,
): Promise<void> {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile || (profile.role !== "lead" && profile.role !== "staff"))
    throw new Error("Not allowed");

  await respondToShift(supabase, shiftId, { status: "accepted" });
  await notify(supabase, assigneeId, "Extra time approved", shiftSummary);
  revalidateSchedule();
}

export async function declineProposedShiftAction(
  shiftId: string,
  assigneeId: string,
  shiftSummary: string,
): Promise<void> {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile || (profile.role !== "lead" && profile.role !== "staff"))
    throw new Error("Not allowed");

  await respondToShift(supabase, shiftId, { status: "declined" });
  await notify(supabase, assigneeId, "Extra time declined", shiftSummary);
  revalidateSchedule();
}

export async function withdrawProposedShiftAction(
  shiftId: string,
): Promise<void> {
  const supabase = await createClient();
  await deleteShift(supabase, shiftId);
  revalidateSchedule();
}
