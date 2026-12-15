/**
 * جماعت وار فیس وصولی کا خلاصہ (15-12-2026)
 * متوقع فیس رعایت کے بعد والی (effective) ہے؛ مکمل معافی والے
 * طلبہ گنتی میں نہیں آتے۔ وصول شدہ اسی مہینے کی فعال ادائیگیاں ہیں۔
 */
export interface ClassFeeStudent {
  id: string;
  department: string;
  class_name: string | null;
  section: string;
  expected: number | null;
}

export interface ClassFeeRow {
  key: string;
  department: string;
  className: string;
  section: string;
  students: number;
  expected: number;
  collected: number;
  remaining: number;
}

export function summarizeClassFees(
  students: ClassFeeStudent[],
  collectedByStudent: Map<string, number>,
): { rows: ClassFeeRow[]; totals: Omit<ClassFeeRow, "key" | "department" | "className" | "section"> } {
  const map = new Map<string, ClassFeeRow>();
  for (const s of students) {
    const expected = s.expected ?? 0;
    if (expected <= 0) continue;
    const className = s.class_name ?? "";
    const key = `${s.department}|${className}|${s.section}`;
    let row = map.get(key);
    if (!row) {
      row = {
        key,
        department: s.department,
        className,
        section: s.section,
        students: 0,
        expected: 0,
        collected: 0,
        remaining: 0,
      };
      map.set(key, row);
    }
    row.students += 1;
    row.expected += expected;
    row.collected += collectedByStudent.get(s.id) ?? 0;
  }
  const rows = [...map.values()]
    .map((r) => ({ ...r, remaining: Math.max(0, r.expected - r.collected) }))
    .sort(
      (a, b) =>
        a.department.localeCompare(b.department) ||
        a.className.localeCompare(b.className, "ur") ||
        a.section.localeCompare(b.section),
    );
  const totals = rows.reduce(
    (acc, r) => ({
      students: acc.students + r.students,
      expected: acc.expected + r.expected,
      collected: acc.collected + r.collected,
      remaining: acc.remaining + r.remaining,
    }),
    { students: 0, expected: 0, collected: 0, remaining: 0 },
  );
  return { rows, totals };
}
