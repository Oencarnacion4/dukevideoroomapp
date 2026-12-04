import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Hit once a day by a scheduler (Vercel Cron, see vercel.json) — no signed-in
 * user, so reads/writes go through anon-grantable paths (opponent_espn_ids
 * is anon-selectable; sync_opponent_games() is SECURITY DEFINER, migration
 * 0022).
 *
 * Uses ESPN's undocumented site.api team-schedule endpoint. This is NOT an
 * official, supported API — the shape below is reverse-engineered from
 * community tooling (hoopR, cfbfastR and similar), not verified against a
 * live response, since this project's dev sandbox can't reach espn.com to
 * confirm it. If ESPN changes the shape, rate-limits, or blocks a request,
 * that one opponent just fails and the rest still sync — manual entry on
 * the Game Prep tab always works regardless of whether this route works at
 * all.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const supabase = await createClient();
  const { data: ids, error } = await supabase
    .from("opponent_espn_ids")
    .select("opponent, espn_team_id");
  if (error) {
    // Migration 0022 may not have run yet on this Supabase project.
    if (error.message?.includes("schema cache")) {
      return NextResponse.json({
        synced: 0,
        note: "opponent games migration not run yet",
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const results: Record<string, string> = {};
  for (const row of ids ?? []) {
    try {
      const games = await fetchEspnSchedule(row.espn_team_id);
      if (games.length === 0) {
        results[row.opponent] = "no games found";
        continue;
      }
      const { error: rpcError } = await supabase.rpc("sync_opponent_games", {
        p_opponent: row.opponent,
        p_games: games,
      });
      results[row.opponent] = rpcError
        ? `error: ${rpcError.message}`
        : `${games.length} games`;
    } catch (err) {
      results[row.opponent] =
        `fetch failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  return NextResponse.json({ results });
}

interface EspnGame {
  date: string;
  time: string | null;
  label: string;
  espn_event_id: string;
}

async function fetchEspnSchedule(teamId: string): Promise<EspnGame[]> {
  const res = await fetch(
    `https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams/${teamId}/schedule`,
    { cache: "no-store" },
  );
  if (!res.ok) throw new Error(`ESPN responded ${res.status}`);
  const json = await res.json();
  const events = Array.isArray(json?.events) ? json.events : [];
  const games: EspnGame[] = [];
  for (const ev of events) {
    const iso = typeof ev?.date === "string" ? ev.date : null;
    if (!iso) continue;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) continue;
    const date = d.toISOString().slice(0, 10);
    const time = d.toISOString().slice(11, 16);
    const label =
      typeof ev?.shortName === "string"
        ? ev.shortName
        : typeof ev?.name === "string"
          ? ev.name
          : "Game";
    games.push({
      date,
      time,
      label,
      espn_event_id: String(ev.id ?? `${date}-${label}`),
    });
  }
  return games;
}
