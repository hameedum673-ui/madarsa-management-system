/**
 * منسلک واؤچر کی پہچان — تنخواہ، پیشگی، وظائف اور طلبہ اخراجات کے
 * خودکار واؤچر اخراجات میں نظر آتے ہیں مگر وہاں سے منسوخ نہیں ہوتے؛
 * منسوخی صرف اصل صفحے سے ہوتی ہے تاکہ اصل ریکارڈ بھی ساتھ ٹھیک ہو
 * اور بیلنس نہ بگڑے (حمید کا فیصلہ 16-12-2026)۔
 * لنک الٹی سمت میں ہے: اصل میزوں میں expense_id ہوتا ہے۔
 */
import type { createClient } from "@/lib/supabase/server";

export type LinkedVoucherSource =
  | "salary"
  | "advance"
  | "welfare"
  | "student_exp";

export const LINKED_VOUCHER_TABLES: {
  source: LinkedVoucherSource;
  table: string;
}[] = [
  { source: "salary", table: "salary_payments" },
  { source: "advance", table: "salary_advances" },
  { source: "welfare", table: "welfare_records" },
  { source: "student_exp", table: "student_expenses" },
];

/** پہلا ملا ہوا ذریعہ — خالص منطق، جانچ کے لیے */
export function pickLinkedSource(
  found: Partial<Record<LinkedVoucherSource, boolean>>,
): LinkedVoucherSource | null {
  for (const { source } of LINKED_VOUCHER_TABLES) {
    if (found[source]) return source;
  }
  return null;
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * ایک واؤچر کس فعال اصل ریکارڈ سے جڑا ہے؟ نہ ہو تو null۔
 * میز نہ بنی ہو (پرانی SQL) تو وہ ذریعہ چھوڑ دیا جاتا ہے۔
 */
export async function linkedVoucherSource(
  supabase: Supabase,
  madrasaId: string,
  expenseId: string,
): Promise<LinkedVoucherSource | null> {
  const results = await Promise.all(
    LINKED_VOUCHER_TABLES.map(async ({ source, table }) => {
      const { data } = await supabase
        .from(table)
        .select("id")
        .eq("madrasa_id", madrasaId)
        .eq("expense_id", expenseId)
        .eq("status", "active")
        .limit(1);
      return [source, (data?.length ?? 0) > 0] as const;
    }),
  );
  return pickLinkedSource(Object.fromEntries(results));
}

/** فہرست کے واؤچروں میں سے جڑے ہوئے واؤچروں کا ذریعہ (id → source) */
export async function linkedVoucherSources(
  supabase: Supabase,
  madrasaId: string,
  expenseIds: string[],
): Promise<Map<string, LinkedVoucherSource>> {
  const map = new Map<string, LinkedVoucherSource>();
  if (expenseIds.length === 0) return map;
  const results = await Promise.all(
    LINKED_VOUCHER_TABLES.map(async ({ source, table }) => {
      const { data } = await supabase
        .from(table)
        .select("expense_id")
        .eq("madrasa_id", madrasaId)
        .eq("status", "active")
        .in("expense_id", expenseIds);
      return { source, rows: (data ?? []) as { expense_id: string }[] };
    }),
  );
  for (const { source, rows } of results) {
    for (const row of rows) {
      if (!map.has(row.expense_id)) map.set(row.expense_id, source);
    }
  }
  return map;
}
