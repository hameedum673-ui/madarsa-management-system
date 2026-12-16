/**
 * شعبہ وار طلبہ خلاصہ (15-12-2026) — فعال طلبہ کو شعبہ (حفظ/ناظرہ/
 * درسِ نظامی/اسکول)، جماعت اور بنین/بنات کے حساب سے گنتا ہے۔
 * شعبے کا ذیلی مجموعہ اور کل مجموعہ بھی دیتا ہے۔
 */
export interface StrengthStudent {
  department: string;
  class_name: string | null;
  section: string | null;
}

export interface StrengthRow {
  department: string;
  className: string;
  banin: number;
  banat: number;
  total: number;
}

export interface StrengthDepartment {
  department: string;
  rows: StrengthRow[];
  banin: number;
  banat: number;
  total: number;
}

export interface StudentStrength {
  departments: StrengthDepartment[];
  banin: number;
  banat: number;
  total: number;
}

export function studentStrength(
  students: StrengthStudent[],
  departmentOrder: readonly string[],
): StudentStrength {
  const byDept = new Map<string, Map<string, StrengthRow>>();
  for (const s of students) {
    const className = (s.class_name ?? "").trim() || "—";
    if (!byDept.has(s.department)) byDept.set(s.department, new Map());
    const classes = byDept.get(s.department)!;
    if (!classes.has(className)) {
      classes.set(className, {
        department: s.department,
        className,
        banin: 0,
        banat: 0,
        total: 0,
      });
    }
    const row = classes.get(className)!;
    if ((s.section ?? "banat") === "banin") row.banin += 1;
    else row.banat += 1;
    row.total += 1;
  }

  const departments: StrengthDepartment[] = [];
  for (const dept of departmentOrder) {
    const classes = byDept.get(dept);
    if (!classes || classes.size === 0) continue;
    // سادہ موازنہ — localeCompare کا Intl کولیشن 10ms حد میں بھاری ہے
    const rows = [...classes.values()].sort((a, b) =>
      a.className < b.className ? -1 : a.className > b.className ? 1 : 0,
    );
    departments.push({
      department: dept,
      rows,
      banin: rows.reduce((sum, r) => sum + r.banin, 0),
      banat: rows.reduce((sum, r) => sum + r.banat, 0),
      total: rows.reduce((sum, r) => sum + r.total, 0),
    });
  }

  return {
    departments,
    banin: departments.reduce((sum, d) => sum + d.banin, 0),
    banat: departments.reduce((sum, d) => sum + d.banat, 0),
    total: departments.reduce((sum, d) => sum + d.total, 0),
  };
}
