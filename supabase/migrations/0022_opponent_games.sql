-- Opponent folders need re-checking every time the opponent plays one of
-- their OWN games before facing Duke, not just on a fixed day-offset from
-- our tip. This table is the shared source of truth for "when did/will this
-- opponent play" — populated either by an admin-set ESPN team id (synced by
-- a cron job) or typed in by hand. Both paths write the same rows, so the
-- app works the same whether ESPN cooperates or not.

create table if not exists opponent_games (
  id uuid primary key default gen_random_uuid(),
  opponent text not null,
  date date not null,
  game_time time,
  label text not null,
  source text not null check (source in ('espn', 'manual')),
  espn_event_id text,
  created_at timestamptz not null default now(),
  unique (opponent, date, label)
);

create index if not exists opponent_games_opponent_idx on opponent_games (opponent);

alter table opponent_games enable row level security;

-- Everyone can see when opponents are playing — same crew-wide visibility as the rest of game prep.
create policy opponent_games_select on opponent_games for select to authenticated using (true);

create policy opponent_games_admin_write on opponent_games
  for all to authenticated
  using (current_role_name() in ('lead', 'staff'))
  with check (current_role_name() in ('lead', 'staff'));

grant select, insert, update, delete on opponent_games to authenticated;

-- Which ESPN team id maps to each opponent name, set once by an admin (find
-- it in the URL of the team's ESPN page). Optional — an opponent with none
-- set just never gets auto-synced, and manual entry still works fine.
create table if not exists opponent_espn_ids (
  opponent text primary key,
  espn_team_id text not null,
  set_by uuid references profiles (id),
  created_at timestamptz not null default now()
);

alter table opponent_espn_ids enable row level security;

-- Also selectable by anon: the cron sync route has no signed-in user and
-- needs to read this table to know which opponents to fetch. Just a text id
-- mapping, nothing sensitive.
create policy opponent_espn_ids_select on opponent_espn_ids for select to authenticated, anon using (true);

create policy opponent_espn_ids_admin_write on opponent_espn_ids
  for all to authenticated
  using (current_role_name() in ('lead', 'staff'))
  with check (current_role_name() in ('lead', 'staff'));

grant select on opponent_espn_ids to anon;
grant select, insert, update, delete on opponent_espn_ids to authenticated;

-- ---------------------------------------------------------------------
-- The cron sync has no signed-in user (same situation as
-- send_game_prep_reminders), so it writes through this SECURITY DEFINER
-- function instead of the admin RLS policy above. p_games is a JSON array
-- of {date, time, label, espn_event_id}.
-- ---------------------------------------------------------------------
create or replace function sync_opponent_games(p_opponent text, p_games jsonb) returns integer
  language plpgsql security definer set search_path = public as $$
declare
  rec jsonb;
  n integer := 0;
begin
  for rec in select * from jsonb_array_elements(p_games) loop
    insert into opponent_games (opponent, date, game_time, label, source, espn_event_id)
    values (
      p_opponent,
      (rec ->> 'date')::date,
      nullif(rec ->> 'time', '')::time,
      rec ->> 'label',
      'espn',
      rec ->> 'espn_event_id'
    )
    on conflict (opponent, date, label) do update
      set game_time = excluded.game_time, espn_event_id = excluded.espn_event_id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function sync_opponent_games(text, jsonb) from public;
grant execute on function sync_opponent_games(text, jsonb) to anon, authenticated;
