-- "Add cover" (used to put an extra/replacement person on a game role) never
-- passed opponent/home_away through to the new shift row, so every row it
-- ever created has opponent = null. Those rows still show up correctly on
-- the Schedule page (grouped by date/time/location, not opponent), but
-- anything keyed by opponent — the Game Prep tab, the games leaderboard,
-- the game roster table — silently drops them, since it can't tell which
-- game they belong to.
--
-- One-time repair: backfill opponent/home_away onto every such row from a
-- sibling row of the same game (same date/start_time/end_time/location)
-- that does have it set. The app code is also fixed (addCoverAction now
-- passes these through) so this gap won't reopen for new cover-adds.

update shifts s
set opponent = sib.opponent, home_away = sib.home_away
from shifts sib
where s.session_type = 'Game'
  and s.opponent is null
  and sib.session_type = 'Game'
  and sib.opponent is not null
  and sib.date = s.date
  and sib.start_time = s.start_time
  and coalesce(sib.end_time, '00:00'::time) = coalesce(s.end_time, '00:00'::time)
  and sib.location = s.location;
