-- New checklist item: "Folder ready for handoff" (src/lib/domain/game-prep.ts).
-- Its deadline is timed off Duke's PREVIOUS game, not this game's opponent —
-- ready by that previous game's shootaround if we were home for it, or the
-- day before if we were traveling for it.

alter table game_prep_items drop constraint if exists game_prep_items_item_key_check;
alter table game_prep_items add constraint game_prep_items_item_key_check
  check (
    item_key in (
      'folder_handoff', 'personnel_extendeds', 'select_clips', 'ato_bob_sob', 'blue_ribbon', 'late_game',
      'recent_clips'
    )
  );

create or replace function send_game_prep_reminders() returns integer
  language plpgsql security definer set search_path = public as $$
declare
  sent_count integer := 0;
  rec record;
begin
  for rec in
    with reminders as (
      select gs.game_date, gs.opponent, gs.profile_id, 'folder_handoff'::text as item_key,
             (
               select case when prev.home_away = 'home' then prev.date else prev.date - 1 end
               from shifts prev
               where prev.session_type = 'Game' and prev.date < gs.game_date
               order by prev.date desc
               limit 1
             ) - 1 as remind_date
      from game_scouts gs
      union all
      select gs.game_date, gs.opponent, gs.profile_id, 'personnel_extendeds',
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
        when 'folder_handoff' then 'Folder ready for handoff'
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
