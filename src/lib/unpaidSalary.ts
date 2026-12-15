/**
 * باقی تنخواہ فہرست — خالص حساب (15-12-2026)
 * جن کی مقررہ تنخواہ طے ہے اور اس مہینے فعال ادائیگی نہیں، وہ باقی۔
 * قابلِ ادا = تنخواہ − min(باقی پیشگی, تنخواہ)
 */
export interface UnpaidPerson {
  id: string;
  type: string;
  name: string;
  monthly_salary: number | null;
}

export interface UnpaidRow extends UnpaidPerson {
  salary: number;
  advance: number;
  net: number;
}

export function unpaidSalaries(
  persons: UnpaidPerson[],
  paidKeys: Set<string>,
  advanceByPerson: Map<string, number>,
): { rows: UnpaidRow[]; totalNet: number; withSalary: number } {
  const rows: UnpaidRow[] = [];
  let withSalary = 0;
  for (const p of persons) {
    const salary = p.monthly_salary ?? 0;
    if (salary <= 0) continue;
    withSalary += 1;
    if (paidKeys.has(`${p.type}:${p.id}`)) continue;
    const advance = Math.max(0, advanceByPerson.get(`${p.type}:${p.id}`) ?? 0);
    rows.push({ ...p, salary, advance, net: salary - Math.min(advance, salary) });
  }
  return {
    rows,
    totalNet: rows.reduce((s, r) => s + r.net, 0),
    withSalary,
  };
}
