-- Select clips' deadline is no longer a fixed "4 days before the game" —
-- it follows the opponent's actual last game before our tip (migration
-- 0022, src/lib/domain/game-prep.ts gamePrepItemsForGame). The reminder
-- sweep was still using the old fixed offset, so it could ping scouts at
-- the wrong time (or not at all, if the real due date never lined up with
-- the hardcoded one). This recomputes select_clips' due date the same way
-- the app does, falling back to the old 4-day default when we don't have
-- opponent_games data for that opponent yet.

create or replace function send_game_prep_reminders() returns integer
  language plpgsql security definer set search_path = public as $$
declare
  sent_count integer := 0;
  rec record;
begin
  for rec in
    with reminders as (
      select gs.game_date, gs.opponent, gs.profile_id, 'personnel_extendeds'::text as item_key,
             gs.game_date - 9 as remind_date
      from game_scouts gs
      union all
      select gs.game_date, gs.opponent, gs.profile_id, 'select_clips',
             coalesce(
               (select max(og.date) from opponent_games og where og.opponent = gs.opponent and og.date < gs.game_date),
               gs.game_date - 4
             ) - 1
      from game_scouts gs
      union all
      select gs.game_date, gs.opponent, gs.profile_id, 'ato_bob_sob',
             gs.game_date - 4
      from game_scouts gs
      union all
      select gs.game_date, gs.opponent, gs.profile_id, 'blue_ribbon',
             gs.game_date - 4
      from game_scouts gs
      union all
      select gs.game_date, gs.opponent, gs.profile_id, 'late_game',
             gs.game_date - 4
      from game_scouts gs
      where gs.opponent in (
        'Georgia Tech', 'California', 'Syracuse', 'Pittsburgh', 'Stanford', 'Boston College',
        'Wake Forest', 'Notre Dame', 'Clemson', 'Miami', 'Virginia', 'SMU', 'North Carolina',
        'Florida State', 'Louisville', 'NC State',
        'Michigan State', 'Illinois', 'Florida', 'Georgia', 'Texas Tech',
        'UConn', 'Washington State', 'Gonzaga'
      )
    )
    select r.game_date, r.opponent, r.profile_id, r.item_key
    from reminders r
    left join game_prep_items gpi
      on gpi.game_date = r.game_date and gpi.opponent = r.opponent and gpi.item_key = r.item_key
    where r.remind_date = current_date
      and coalesce(gpi.done, false) = false
      and gpi.reminder_sent_at is null
  loop
    perform create_notification(
      rec.profile_id,
      'Scouting reminder: ' || rec.opponent,
      (case rec.item_key
        when 'personnel_extendeds' then 'Personnel Extendeds'
        when 'select_clips' then 'Select clips'
        when 'ato_bob_sob' then 'ATOs/BOBs/SOBs'
        when 'blue_ribbon' then 'Blue Ribbon + folders'
        when 'late_game' then 'Late game'
      end) || ' is due soon — vs. ' || rec.opponent || ' on ' || to_char(rec.game_date, 'Mon DD') || '.'
    );

    insert into game_prep_items (game_date, opponent, item_key, reminder_sent_at)
    values (rec.game_date, rec.opponent, rec.item_key, now())
    on conflict (game_date, opponent, item_key) do update set reminder_sent_at = now();

    sent_count := sent_count + 1;
  end loop;

  return sent_count;
end;
$$;
