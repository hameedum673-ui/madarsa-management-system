/** عطیہ دہندگان کا خلاصہ — خالص حساب (15-12-2026) */
export type DonorHead = "zakat" | "ushr" | "donation";

export interface DonorRecord {
  head: DonorHead;
  name: string;
  phone: string | null;
  amount: number;
}

export interface DonorRow {
  key: string;
  name: string;
  phone: string | null;
  count: number;
  zakat: number;
  ushr: number;
  donation: number;
  total: number;
}

export function summarizeDonors(records: DonorRecord[]): {
  rows: DonorRow[];
  totals: { count: number; zakat: number; ushr: number; donation: number; total: number };
} {
  const byKey = new Map<string, DonorRow>();
  for (const r of records) {
    const name = (r.name ?? "").trim().replace(/\s+/g, " ");
    if (!name) continue;
    const phone = (r.phone ?? "").trim() || null;
    const key = `${name.toLowerCase()}|${phone ?? ""}`;
    let row = byKey.get(key);
    if (!row) {
      row = { key, name, phone, count: 0, zakat: 0, ushr: 0, donation: 0, total: 0 };
      byKey.set(key, row);
    }
    const amount = Number(r.amount ?? 0);
    row.count += 1;
    row[r.head] += amount;
    row.total += amount;
    if (!row.phone && phone) row.phone = phone;
  }
  const rows = [...byKey.values()].sort(
    (a, b) => b.total - a.total || b.count - a.count || a.name.localeCompare(b.name),
  );
  const totals = rows.reduce(
    (acc, r) => ({
      count: acc.count + r.count,
      zakat: acc.zakat + r.zakat,
      ushr: acc.ushr + r.ushr,
      donation: acc.donation + r.donation,
      total: acc.total + r.total,
    }),
    { count: 0, zakat: 0, ushr: 0, donation: 0, total: 0 },
  );
  return { rows, totals };
}
