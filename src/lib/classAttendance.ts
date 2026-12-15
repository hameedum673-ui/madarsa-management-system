import type { AttendanceStatus } from "@/lib/attendance";

export interface ClassAttendanceRow {
  department: string;
  section: string;
  className: string;
  total: number;
  marked: number;
  present: number;
  /** حاضر / کل طلبہ فیصد؛ حاضری نہ لگی ہو تو null */
  percentage: number | null;
}

export function classAttendanceSummary(
  students: { id: string; department: string; section: string; class_name: string | null }[],
  attendance: Record<string, AttendanceStatus>,
): ClassAttendanceRow[] {
  const map = new Map<string, ClassAttendanceRow>();
  for (const s of students) {
    const className = s.class_name ?? "";
    const key = `${s.department}|${s.section}|${className}`;
    let row = map.get(key);
    if (!row) {
      row = { department: s.department, section: s.section, className, total: 0, marked: 0, present: 0, percentage: null };
      map.set(key, row);
    }
    row.total++;
    const status = attendance[s.id];
    if (status) {
      row.marked++;
      if (status === "present") row.present++;
    }
  }
  const rows = [...map.values()];
  for (const r of rows) r.percentage = r.marked === 0 ? null : (r.present / r.total) * 100;
  // کم فیصد پہلے؛ حاضری نہ لگی ہوئی جماعتیں آخر میں
  rows.sort((a, b) => {
    if (a.percentage === null && b.percentage === null) return a.className.localeCompare(b.className, "ur");
    if (a.percentage === null) return 1;
    if (b.percentage === null) return -1;
    return a.percentage - b.percentage;
  });
  return rows;
}
