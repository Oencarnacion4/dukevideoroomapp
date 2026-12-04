import type { SupabaseClient } from "@supabase/supabase-js";
import type { GamePrepItemKey } from "@/lib/domain/game-prep";

export interface GamePrepItemRow {
  id: string;
  game_date: string;
  opponent: string;
  item_key: GamePrepItemKey;
  done: boolean;
  done_by: string | null;
  done_at: string | null;
  done_by_profile: { id: string; full_name: string } | null;
}

export interface GameScoutRow {
  id: string;
  game_date: string;
  opponent: string;
  profile_id: string;
  assigned_by: string;
}

export interface GameScoutWithProfile extends GameScoutRow {
  profile: { id: string; full_name: string } | null;
}

/**
 * True if this looks like "table doesn't exist yet" rather than a real
 * failure — migration 0017 not run yet. PGRST205 ("Could not find the
 * table ... in the schema cache") is PostgREST's own code for this; 42P01
 * (undefined_table) is Postgres's, in case it ever reaches us unwrapped.
 */
function isMissingTable(error: { code?: string; message?: string }): boolean {
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    !!error.message?.includes("schema cache")
  );
}

export async function listGamePrepItems(
  supabase: SupabaseClient,
): Promise<GamePrepItemRow[]> {
  const { data, error } = await supabase
    .from("game_prep_items")
    .select("*, done_by_profile:done_by(id, full_name)");
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return data as unknown as GamePrepItemRow[];
}

export async function listGameScouts(
  supabase: SupabaseClient,
): Promise<GameScoutWithProfile[]> {
  const { data, error } = await supabase
    .from("game_scouts")
    .select("*, profile:profile_id(id, full_name)");
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return data as unknown as GameScoutWithProfile[];
}

/**
 * No row exists for an item until it's first toggled — this upserts rather
 * than updating by id, so it works the same whether the row already exists
 * (a prior toggle, or a reminder sweep that inserted a placeholder) or not
 * (first time anyone's touched this item, including games imported before
 * this feature existed).
 */
export async function setPrepItemDone(
  supabase: SupabaseClient,
  gameDate: string,
  opponent: string,
  itemKey: GamePrepItemKey,
  done: boolean,
  profileId: string,
): Promise<void> {
  const { error } = await supabase.from("game_prep_items").upsert(
    {
      game_date: gameDate,
      opponent,
      item_key: itemKey,
      done,
      done_by: done ? profileId : null,
      done_at: done ? new Date().toISOString() : null,
    },
    { onConflict: "game_date,opponent,item_key" },
  );
  if (error) throw error;
}

export async function addGameScout(
  supabase: SupabaseClient,
  gameDate: string,
  opponent: string,
  profileId: string,
  assignedBy: string,
): Promise<void> {
  const { error } = await supabase.from("game_scouts").insert({
    game_date: gameDate,
    opponent,
    profile_id: profileId,
    assigned_by: assignedBy,
  });
  if (error) throw error;
}

export async function removeGameScout(
  supabase: SupabaseClient,
  id: string,
): Promise<void> {
  const { error } = await supabase.from("game_scouts").delete().eq("id", id);
  if (error) throw error;
}

export interface OpponentGameRow {
  id: string;
  opponent: string;
  date: string;
  game_time: string | null;
  label: string;
  source: "espn" | "manual";
}

/** Every opponent's own games on file (any source) — small table, fetched whole like game_scouts/game_prep_items. */
export async function listOpponentGames(
  supabase: SupabaseClient,
): Promise<OpponentGameRow[]> {
  const { data, error } = await supabase.from("opponent_games").select("*");
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return data;
}

export async function addOpponentGame(
  supabase: SupabaseClient,
  opponent: string,
  date: string,
  time: string | null,
  label: string,
): Promise<void> {
  const { error } = await supabase
    .from("opponent_games")
    .upsert(
      { opponent, date, game_time: time, label, source: "manual" },
      { onConflict: "opponent,date,label" },
    );
  if (error) throw error;
}

export async function removeOpponentGame(
  supabase: SupabaseClient,
  id: string,
): Promise<void> {
  const { error } = await supabase.from("opponent_games").delete().eq("id", id);
  if (error) throw error;
}

/** Bulk-imports a whole season's worth of opponent games at once — see parseFolderSchedule. */
export async function bulkUpsertOpponentGames(
  supabase: SupabaseClient,
  games: {
    opponent: string;
    date: string;
    time: string | null;
    label: string;
  }[],
): Promise<void> {
  if (games.length === 0) return;
  const { error } = await supabase.from("opponent_games").upsert(
    games.map((g) => ({
      opponent: g.opponent,
      date: g.date,
      game_time: g.time,
      label: g.label,
      source: "manual",
    })),
    { onConflict: "opponent,date,label" },
  );
  if (error) throw error;
}

export interface OpponentEspnIdRow {
  opponent: string;
  espn_team_id: string;
}

export async function listOpponentEspnIds(
  supabase: SupabaseClient,
): Promise<OpponentEspnIdRow[]> {
  const { data, error } = await supabase
    .from("opponent_espn_ids")
    .select("opponent, espn_team_id");
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return data;
}

export async function setOpponentEspnId(
  supabase: SupabaseClient,
  opponent: string,
  espnTeamId: string,
  setBy: string,
): Promise<void> {
  const { error } = await supabase
    .from("opponent_espn_ids")
    .upsert(
      { opponent, espn_team_id: espnTeamId, set_by: setBy },
      { onConflict: "opponent" },
    );
  if (error) throw error;
}
