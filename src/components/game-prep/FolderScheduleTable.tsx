import type { ScheduleRow } from "@/lib/domain/game-prep";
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

function StatusTag({ row, today }: { row: ScheduleRow; today: string }) {
  if (row.kind === "game") return null;
  if (row.done) return <Tag variant="neutral">Done</Tag>;
  if (row.date < today) return <Tag variant="accent">Overdue</Tag>;
  if (row.date === today) return <Tag variant="outline">Due today</Tag>;
  return null;
}

/**
 * Date | Description | Time, every upcoming game interleaved with its own
 * folder deadlines — table-fixed + break-words (not whitespace-nowrap) so
 * the whole thing fits in one phone-width screenshot, same technique as the
 * game roster table.
 */
export function FolderScheduleTable({
  rows,
  today,
}: {
  rows: ScheduleRow[];
  today: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-[13px] text-(--color-text-50)">
        No upcoming games yet.
      </p>
    );
  }

  return (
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
            Description
          </th>
          <th className="p-1.5 font-medium text-(--color-text-55)">Time</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr
            key={`${row.date}|${row.opponent}|${row.itemKey ?? "game"}|${i}`}
            className={
              row.kind === "game"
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
                  className={row.kind === "game" ? "font-medium" : undefined}
                >
                  {row.description}
                </span>
                <StatusTag row={row} today={today} />
              </span>
            </td>
            <td className="p-1.5 align-top break-words text-(--color-text-50)">
              {row.kind === "game"
                ? row.time
                  ? pgTimeToLabel(row.time)
                  : "TBD"
                : "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
