import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/data/profiles";
import { listGameShifts } from "@/lib/data/shifts";
import { listGamePrepItems, listOpponentGames } from "@/lib/data/game-prep";
import {
  buildFolderScheduleSections,
  type OpponentGame,
} from "@/lib/domain/game-prep";
import { distinctGames } from "@/lib/domain/games";
import { OverlayHeader } from "@/components/chrome/OverlayHeader";
import { FolderScheduleTable } from "@/components/game-prep/FolderScheduleTable";

export default async function FolderSchedulePage() {
  const supabase = await createClient();
  const profile = await getCurrentProfile(supabase);
  if (!profile) redirect("/sign-in");
  if (profile.role === "masters") redirect("/classes");

  const [gameShifts, prepItems, opponentGames] = await Promise.all([
    listGameShifts(supabase),
    listGamePrepItems(supabase),
    listOpponentGames(supabase),
  ]);

  const games = distinctGames(gameShifts);

  const opponentGamesByOpponent: Record<string, OpponentGame[]> = {};
  for (const g of opponentGames) {
    (opponentGamesByOpponent[g.opponent] ??= []).push({
      date: g.date,
      time: g.game_time,
      label: g.label,
    });
  }

  const doneKeys = new Set(
    prepItems
      .filter((i) => i.done)
      .map((i) => `${i.game_date}|${i.opponent}|${i.item_key}`),
  );

  const today = new Date().toISOString().slice(0, 10);
  const sections = buildFolderScheduleSections(
    games,
    opponentGamesByOpponent,
    doneKeys,
    today,
  );

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-(--color-bg)">
      <OverlayHeader eyebrow="Game prep" title="Folder schedule" />
      <div className="flex flex-1 flex-col gap-5 p-4 pb-24">
        <p className="text-[13px] text-(--color-text-62)">
          Every opponent&apos;s own games, their folder&apos;s update/print
          dates, and our games — the same Date / Game or folder deadline / Time
          layout as the printed master schedule.
        </p>
        {sections.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-(--color-text-50)">
            Nothing upcoming yet.
          </p>
        ) : (
          sections.map((section, i) => (
            <FolderScheduleTable key={i} section={section} today={today} />
          ))
        )}
      </div>
    </div>
  );
}
