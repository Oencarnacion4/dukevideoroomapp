import type {
  FolderScheduleSection,
  ScheduleRow,
} from "@/lib/domain/game-prep";
import { pgTimeToLabel } from "@/lib/domain/time";
import { Tag } from "@/components/ui/Tag";

function formatRowDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

const TRACKED_KINDS = new Set<ScheduleRow["kind"]>([
  "folder_final_update",
  "folder_handoff",
]);

function StatusTag({ row, today }: { row: ScheduleRow; today: string }) {
  if (!TRACKED_KINDS.has(row.kind)) return null;
  if (row.done) return <Tag variant="neutral">Done</Tag>;
  if (row.date < today) return <Tag variant="accent">Overdue</Tag>;
  if (row.date === today) return <Tag variant="outline">Due today</Tag>;
  return null;
}

/**
 * One "AFTER DUKE PLAYS ___" window of the folder schedule — Date |
 * Game or folder deadline | Time, same layout as the printed master
 * schedule doc. table-fixed + break-words (not whitespace-nowrap) so the
 * whole thing fits in one phone-width screenshot, same technique as the
 * game roster table.
 */
export function FolderScheduleTable({
  section,
  today,
}: {
  section: FolderScheduleSection;
  today: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div>
        <p className="font-(family-name:--font-heading) text-[11px] font-semibold tracking-[0.06em] text-(--color-text-70) uppercase">
          {section.afterOpponent
            ? `After Duke plays ${section.afterOpponent}`
            : "Coming up"}
        </p>
        <p className="text-[11.5px] text-(--color-text-50)">
          Next: {section.nextOpponent}
          {section.inTwoGamesOpponent &&
            ` · In two games: ${section.inTwoGamesOpponent}`}
        </p>
      </div>
      <table className="w-full table-fixed border-collapse border border-(--color-divider) text-[11.5px]">
        <colgroup>
          <col className="w-[22%]" />
          <col />
          <col className="w-[20%]" />
        </colgroup>
        <thead>
          <tr className="border-b border-(--color-divider) text-left">
            <th className="p-1.5 font-medium text-(--color-text-55)">Date</th>
            <th className="p-1.5 font-medium text-(--color-text-55)">
              Game or folder deadline
            </th>
            <th className="p-1.5 font-medium text-(--color-text-55)">Time</th>
          </tr>
        </thead>
        <tbody>
          {section.rows.map((row, i) => (
            <tr
              key={i}
              className={
                row.kind === "duke_game"
                  ? "border-b border-(--color-divider) bg-(--color-accent-100)"
                  : "border-b border-(--color-divider) last:border-b-0"
              }
            >
              <td className="p-1.5 align-top break-words">
                {formatRowDate(row.date)}
              </td>
              <td className="p-1.5 align-top break-words">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={
                      row.kind === "duke_game" ? "font-medium" : undefined
                    }
                  >
                    {row.description}
                  </span>
                  <StatusTag row={row} today={today} />
                </span>
              </td>
              <td className="p-1.5 align-top break-words text-(--color-text-50)">
                {(row.kind === "duke_game" || row.kind === "opponent_game") &&
                row.time
                  ? pgTimeToLabel(row.time)
                  : row.kind === "duke_game"
                    ? "TBD"
                    : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
