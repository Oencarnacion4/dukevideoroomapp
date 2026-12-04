"use client";

import { useState, useTransition } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  addOpponentGameAction,
  assignScoutAction,
  importOpponentScheduleAction,
  removeOpponentGameAction,
  removeScoutAction,
  setOpponentEspnIdAction,
  togglePrepItemAction,
} from "@/lib/actions/game-prep";
import {
  gamePrepItemsForGame,
  gamePrepSummary,
  prepItemDueDate,
  prepItemStatus,
  selectClipsNeedsRecheck,
  type GamePrepItemKey,
  type OpponentGame,
  type PreviousGameInfo,
} from "@/lib/domain/game-prep";
import { gameTitle, type GameSummary } from "@/lib/domain/games";
import { addDays, formatShortDate } from "@/lib/domain/time";
import { Card } from "@/components/ui/Card";
import { Tag } from "@/components/ui/Tag";
import { Select, Input, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type {
  GamePrepItemRow,
  GameScoutWithProfile,
  OpponentEspnIdRow,
  OpponentGameRow,
} from "@/lib/data/game-prep";

interface CrewOption {
  id: string;
  full_name: string;
}

function toOpponentGame(row: OpponentGameRow): OpponentGame {
  return { date: row.date, time: row.game_time, label: row.label };
}

/** One-time bulk import of every opponent's own games from the schedule-2026-27.json file — see parseFolderSchedule. */
function ImportScheduleForm() {
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState("");
  const [pending, startTransition] = useTransition();
  const { show } = useToast();

  const runImport = () =>
    startTransition(async () => {
      const res = await importOpponentScheduleAction(raw);
      if (res.error) show(res.error);
      else {
        show(`Imported ${res.imported} opponent games.`);
        setRaw("");
        setOpen(false);
      }
    });

  return (
    <div className="border border-(--color-divider) p-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-left text-[12.5px] font-medium text-(--color-accent-700)"
      >
        Import opponent schedule
        {open ? (
          <ChevronDown size={14} strokeWidth={1.5} />
        ) : (
          <ChevronRight size={14} strokeWidth={1.5} />
        )}
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-[12px] text-(--color-text-62)">
            Paste the whole schedule-2026-27.json file — it loads every
            opponent&apos;s own games at once, so Select clips can follow when
            they actually play instead of guessing.
          </p>
          <Textarea
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder="Paste the schedule JSON here…"
            className="font-mono text-[11px]"
          />
          <Button disabled={!raw.trim() || pending} onClick={runImport}>
            Import
          </Button>
        </div>
      )}
    </div>
  );
}

interface GamePrepViewProps {
  games: GameSummary[];
  prepItems: GamePrepItemRow[];
  scouts: GameScoutWithProfile[];
  opponentGames: OpponentGameRow[];
  opponentEspnIds: OpponentEspnIdRow[];
  assignableCrew: CrewOption[];
  isAdmin: boolean;
  today: string;
}

export function GamePrepView({
  games,
  prepItems,
  scouts,
  opponentGames,
  opponentEspnIds,
  assignableCrew,
  isAdmin,
  today,
}: GamePrepViewProps) {
  const upcoming = games.filter((g) => g.date >= today);
  const soonCutoff = addDays(today, 14);

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 pb-6">
      <div>
        <h4 className="font-(family-name:--font-heading) text-[21px] font-semibold">
          Game prep
        </h4>
        <p className="text-[13px] text-(--color-text-62)">
          Scouting checklist for each opponent — who&apos;s on it, and
          what&apos;s due when.
        </p>
      </div>

      {isAdmin && <ImportScheduleForm />}

      <div className="flex flex-col gap-2">
        {upcoming.map((game) => {
          const gameItems = prepItems.filter(
            (i) => i.game_date === game.date && i.opponent === game.opponent,
          );
          const doneByKey: Partial<Record<GamePrepItemKey, boolean>> = {};
          for (const item of gameItems) doneByKey[item.item_key] = item.done;
          const theirGames = opponentGames.filter(
            (g) => g.opponent === game.opponent,
          );
          // games is sorted by date — look at the FULL list (not just upcoming) so
          // "previous" is Duke's actual last game, even if it's already in the past.
          const gameIdx = games.findIndex(
            (g) => g.date === game.date && g.opponent === game.opponent,
          );
          const previous = gameIdx > 0 ? games[gameIdx - 1] : null;
          const items = gamePrepItemsForGame(
            game.opponent,
            game.date,
            theirGames.map(toOpponentGame),
            previous
              ? { date: previous.date, homeAway: previous.home_away }
              : null,
          );
          const summary = gamePrepSummary(doneByKey, game.date, today, items);
          // Open by default for anything close or already behind — everything further out stays tucked away.
          const defaultOpen = game.date <= soonCutoff || summary.hasOverdue;
          return (
            <GameCard
              key={`${game.date}|${game.opponent}`}
              game={game}
              prepItems={gameItems}
              scouts={scouts.filter(
                (s) =>
                  s.game_date === game.date && s.opponent === game.opponent,
              )}
              opponentGames={theirGames}
              previousGame={
                previous
                  ? { date: previous.date, homeAway: previous.home_away }
                  : null
              }
              espnId={
                opponentEspnIds.find((e) => e.opponent === game.opponent)
                  ?.espn_team_id ?? null
              }
              assignableCrew={assignableCrew}
              isAdmin={isAdmin}
              today={today}
              defaultOpen={defaultOpen}
            />
          );
        })}
        {upcoming.length === 0 && (
          <p className="py-6 text-center text-[13px] text-(--color-text-50)">
            No upcoming games yet.
          </p>
        )}
      </div>
    </div>
  );
}

interface GameCardProps {
  game: GameSummary;
  prepItems: GamePrepItemRow[];
  scouts: GameScoutWithProfile[];
  opponentGames: OpponentGameRow[];
  previousGame: PreviousGameInfo | null;
  espnId: string | null;
  assignableCrew: CrewOption[];
  isAdmin: boolean;
  today: string;
  defaultOpen: boolean;
}

function GameCard({
  game,
  prepItems,
  scouts,
  opponentGames,
  previousGame,
  espnId,
  assignableCrew,
  isAdmin,
  today,
  defaultOpen,
}: GameCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [pending, startTransition] = useTransition();
  const [addTarget, setAddTarget] = useState("");
  const [gameDate, setGameDate] = useState("");
  const [gameLabel, setGameLabel] = useState("");
  const [espnIdInput, setEspnIdInput] = useState(espnId ?? "");
  const { show } = useToast();

  const doneByKey: Partial<Record<GamePrepItemKey, boolean>> = {};
  const doneByName: Partial<Record<GamePrepItemKey, string>> = {};
  const doneAtByKey: Partial<Record<GamePrepItemKey, string>> = {};
  for (const item of prepItems) {
    doneByKey[item.item_key] = item.done;
    if (item.done && item.done_by_profile)
      doneByName[item.item_key] = item.done_by_profile.full_name;
    if (item.done_at) doneAtByKey[item.item_key] = item.done_at;
  }

  const theirGames = opponentGames.map(toOpponentGame);
  const items = gamePrepItemsForGame(
    game.opponent,
    game.date,
    theirGames,
    previousGame,
  );
  const summary = gamePrepSummary(doneByKey, game.date, today, items);
  const scoutCandidates = assignableCrew.filter(
    (c) => !scouts.some((s) => s.profile_id === c.id),
  );
  const allRequiredDone = summary.doneCount === summary.totalRequired;
  const selectClipsNeedsRecheckNow = selectClipsNeedsRecheck(
    theirGames,
    game.date,
    doneAtByKey.select_clips ?? null,
  );

  const toggle = (itemKey: GamePrepItemKey, next: boolean) =>
    startTransition(async () => {
      const res = await togglePrepItemAction(
        game.date,
        game.opponent,
        itemKey,
        next,
      );
      if (res.error) show(res.error);
    });

  const addScout = () =>
    startTransition(async () => {
      if (!addTarget) return;
      const res = await assignScoutAction(game.date, game.opponent, addTarget);
      if (res.error) show(res.error);
      setAddTarget("");
    });

  const removeScout = (id: string) =>
    startTransition(async () => {
      const res = await removeScoutAction(id);
      if (res.error) show(res.error);
    });

  const addOpponentGame = () =>
    startTransition(async () => {
      if (!gameDate || !gameLabel) return;
      const res = await addOpponentGameAction(
        game.opponent,
        gameDate,
        null,
        gameLabel,
      );
      if (res.error) show(res.error);
      else {
        setGameDate("");
        setGameLabel("");
      }
    });

  const removeOpponentGame = (id: string) =>
    startTransition(async () => {
      const res = await removeOpponentGameAction(id);
      if (res.error) show(res.error);
    });

  const saveEspnId = () =>
    startTransition(async () => {
      if (!espnIdInput.trim()) return;
      const res = await setOpponentEspnIdAction(game.opponent, espnIdInput);
      if (res.error) show(res.error);
      else show(`Auto-sync set up for ${game.opponent}.`);
    });

  const scoutNames = scouts
    .map((s) => s.profile?.full_name)
    .filter((n): n is string => !!n);

  return (
    <Card blueprint className="flex flex-col gap-0 p-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-start justify-between gap-2 p-3.5 text-left"
      >
        <div className="flex gap-2">
          {open ? (
            <ChevronDown
              size={16}
              strokeWidth={1.5}
              className="mt-0.5 shrink-0 text-(--color-text-50)"
            />
          ) : (
            <ChevronRight
              size={16}
              strokeWidth={1.5}
              className="mt-0.5 shrink-0 text-(--color-text-50)"
            />
          )}
          <div>
            <h3 className="font-(family-name:--font-heading) text-[16px] font-semibold">
              {gameTitle({
                session_type: "Game",
                opponent: game.opponent,
                home_away: game.home_away,
              })}
            </h3>
            <p className="text-[12px] text-(--color-text-50)">
              {formatShortDate(game.date)} · {game.location}
              {!open && scoutNames.length > 0
                ? ` · ${scoutNames.join(", ")}`
                : ""}
            </p>
          </div>
        </div>
        <Tag
          variant={
            summary.hasOverdue
              ? "accent"
              : allRequiredDone
                ? "accent"
                : "outline"
          }
        >
          {summary.doneCount}/{summary.totalRequired}
          {summary.hasOverdue ? " · overdue" : ""}
        </Tag>
      </button>

      {open && (
        <div className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="flex flex-col gap-1.5 border-t border-(--color-divider) pt-2.5">
            <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-(--color-text-55)">
              Scout{scouts.length === 1 ? "" : "s"}
            </p>
            {scouts.length === 0 && (
              <p className="text-[13px] text-(--color-text-50)">
                Nobody assigned yet.
              </p>
            )}
            {scouts.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2"
              >
                <span className="text-[13px]">
                  {s.profile?.full_name ?? "—"}
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => removeScout(s.id)}
                    disabled={pending}
                    className="text-[12px] font-medium text-(--color-accent-700)"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            {isAdmin && scoutCandidates.length > 0 && (
              <div className="flex gap-2 pt-1">
                <Select
                  value={addTarget}
                  onChange={(e) => setAddTarget(e.target.value)}
                  className="flex-1"
                >
                  <option value="">Add a scout…</option>
                  {scoutCandidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </Select>
                <Button
                  variant="secondary"
                  disabled={!addTarget || pending}
                  onClick={addScout}
                >
                  Add
                </Button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2.5 border-t border-(--color-divider) pt-2.5">
            {items.map((item) => {
              const done = !!doneByKey[item.key];
              const status = prepItemStatus(item, done, game.date, today);
              const due = prepItemDueDate(item, game.date);
              return (
                <label key={item.key} className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={done}
                    disabled={pending}
                    onChange={(e) => toggle(item.key, e.target.checked)}
                    className="mt-0.5 shrink-0"
                  />
                  <span className="flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13.5px]">{item.label}</span>
                      {status === "overdue" && (
                        <Tag variant="accent">Overdue</Tag>
                      )}
                      {status === "due_today" && (
                        <Tag variant="outline">Due today</Tag>
                      )}
                      {status === "optional" && (
                        <Tag variant="neutral">Optional</Tag>
                      )}
                      {item.key === "select_clips" &&
                        selectClipsNeedsRecheckNow && (
                          <Tag variant="accent">
                            Opponent played again — re-check
                          </Tag>
                        )}
                    </span>
                    <span className="block text-[11.5px] text-(--color-text-50)">
                      {done && doneByName[item.key]
                        ? `Done by ${doneByName[item.key]}`
                        : item.dueNote && due
                          ? `${item.dueNote} (${formatShortDate(due)})`
                          : due
                            ? `Due ${formatShortDate(due)}`
                            : "No deadline"}{" "}
                      — {item.hint}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex flex-col gap-1.5 border-t border-(--color-divider) pt-2.5">
            <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-(--color-text-55)">
              {game.opponent}&apos;s games (before they play us)
            </p>
            {theirGames.length === 0 && (
              <p className="text-[13px] text-(--color-text-50)">
                None on file yet.
              </p>
            )}
            {opponentGames.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-2"
              >
                <span className="text-[13px]">
                  {formatShortDate(g.date)} — {g.label}
                  {g.source === "manual" && (
                    <span className="text-(--color-text-50)"> (manual)</span>
                  )}
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => removeOpponentGame(g.id)}
                    disabled={pending}
                    className="text-[12px] font-medium text-(--color-accent-700)"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            {isAdmin && (
              <>
                <div className="flex gap-2 pt-1">
                  <Input
                    type="date"
                    value={gameDate}
                    onChange={(e) => setGameDate(e.target.value)}
                    className="flex-1"
                  />
                  <Input
                    type="text"
                    placeholder="e.g. at Alabama"
                    value={gameLabel}
                    onChange={(e) => setGameLabel(e.target.value)}
                    className="flex-1"
                  />
                  <Button
                    variant="secondary"
                    disabled={!gameDate || !gameLabel || pending}
                    onClick={addOpponentGame}
                  >
                    Add
                  </Button>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Input
                    type="text"
                    placeholder="ESPN team id for auto-sync"
                    value={espnIdInput}
                    onChange={(e) => setEspnIdInput(e.target.value)}
                    className="flex-1"
                  />
                  <Button
                    variant="secondary"
                    disabled={!espnIdInput.trim() || pending}
                    onClick={saveEspnId}
                  >
                    {espnId ? "Update" : "Set up"}
                  </Button>
                </div>
                <p className="text-[10.5px] text-(--color-text-50)">
                  Find it in the opponent&apos;s ESPN team page URL
                  (…/team/_/id/<b>61</b>). Optional — games can also just be
                  added by hand above.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
