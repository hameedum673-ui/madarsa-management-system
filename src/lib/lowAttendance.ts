import type { AttendanceStatus } from "@/lib/attendance";

export interface AttendanceCounts {
  present: number;
  absent: number;
  leave: number;
  sick: number;
  total: number;
  percentage: number;
}

export function countAttendance(
  statuses: AttendanceStatus[],
): AttendanceCounts {
  const c = { present: 0, absent: 0, leave: 0, sick: 0 };
  for (const s of statuses) if (s in c) c[s]++;
  const total = c.present + c.absent + c.leave + c.sick;
  return {
    ...c,
    total,
    percentage: total === 0 ? 0 : (c.present / total) * 100,
  };
}

/** کم حاضری پہلے؛ برابر ہو تو زیادہ غیر حاضر پہلے */
export function compareLowAttendance(
  a: AttendanceCounts,
  b: AttendanceCounts,
): number {
  if (a.percentage !== b.percentage) return a.percentage - b.percentage;
  return b.absent - a.absent;
}
