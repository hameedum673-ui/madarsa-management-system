/**
 * CSV درآمد (آمدنی/اخراجات) — سرور کے مشترکہ مددگار
 *
 * بند مہینوں کی فہرست، پہلے سے موجود ریکارڈ کی دہراؤ کلیدیں،
 * رسید/واؤچر نمبر کی گنتی اور اندراج (نمبر ٹکرائے تو گنتی تازہ
 * کر کے ایک بار پھر — دستی اندراج والا ہی اصول: گنتی + 1)۔
 * سب کچھ صرف اپنے مدرسے کا — madrasaId ہمیشہ لاگ اِن صارف سے۔
 */
import { fetchAllRows } from "@/lib/fetchAll";
import {
  expenseDuplicateKey,
  incomeDuplicateKey,
  type ExpenseImportRow,
  type IncomeImportRow,
} from "@/lib/financeImport";
import type { createClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** بند مہینے (YYYY-MM) — جانچ ناکام ہو تو خالی سیٹ نہیں، null (رک جائیں) */
export async function getClosedMonths(
  supabase: ServerClient,
  madrasaId: string,
): Promise<Set<string> | null> {
  const { data, error } = await fetchAllRows(() =>
    supabase
      .from("month_closings")
      .select("month")
      .eq("madrasa_id", madrasaId)
      .eq("is_closed", true),
  );
  if (error) return null;
  return new Set(
    (data as { month: string }[]).map((r) => String(r.month).slice(0, 7)),
  );
}

export async function writeFinanceAudit(
  supabase: ServerClient,
  madrasaId: string,
  userId: string,
  action: string,
  details: Record<string, string>,
) {
  try {
    await supabase.from("audit_log").insert({
      madrasa_id: madrasaId,
      user_id: userId,
      action,
      details,
    });
  } catch {
    /* آڈٹ ناکام ہو تو اصل کام نہیں رکتا */
  }
}

/* ---------- آمدنی: موجودہ ریکارڈ کی کلیدیں ---------- */

interface FeeExisting {
  student_id: string;
  fee_month: string;
  amount: number;
  payment_date: string;
  students: { name: string } | { name: string }[] | null;
}

function embeddedName(
  s: { name: string } | { name: string }[] | null,
): string {
  if (!s) return "";
  return Array.isArray(s) ? (s[0]?.name ?? "") : s.name;
}

/**
 * پہلے سے موجود فعال آمدنی کی دہراؤ کلیدیں — فیس طالب علم کے
 * نام سے، فنڈز دینے والے کے نام سے۔ منسوخ شدہ نہیں گنے جاتے
 * (منسوخ کے بعد دوبارہ اندراج جائز ہے، جیسے دستی اصول)۔
 */
export async function existingIncomeKeys(
  supabase: ServerClient,
  madrasaId: string,
): Promise<Set<string> | null> {
  const [fees, zakat, ushr, donations] = await Promise.all([
    fetchAllRows(() =>
      supabase
        .from("fee_payments")
        .select("student_id, fee_month, amount, payment_date, students(name)")
        .eq("madrasa_id", madrasaId)
        .eq("status", "active"),
    ),
    fetchAllRows(() =>
      supabase
        .from("zakat_records")
        .select("person_name, amount, record_date, kind")
        .eq("madrasa_id", madrasaId)
        .eq("status", "active"),
    ),
    fetchAllRows(() =>
      supabase
        .from("ushr_records")
        .select("person_name, amount, record_date, kind")
        .eq("madrasa_id", madrasaId)
        .eq("status", "active"),
    ),
    fetchAllRows(() =>
      supabase
        .from("donations")
        .select("donor_name, amount, donation_date, kind")
        .eq("madrasa_id", madrasaId)
        .eq("status", "active"),
    ),
  ]);
  if (fees.error || zakat.error || ushr.error || donations.error)
    return null;

  const keys = new Set<string>();
  for (const f of fees.data as unknown as FeeExisting[]) {
    keys.add(
      incomeDuplicateKey({
        type: "fee",
        date: String(f.payment_date).slice(0, 10),
        amount: Number(f.amount),
        name: embeddedName(f.students),
        feeMonth: f.fee_month,
      }),
    );
    // طالب علم کی شناخت سے بھی — نام کی املا بدلی ہو تو بھی پکڑے
    keys.add(
      incomeDuplicateKey({
        type: "fee",
        date: String(f.payment_date).slice(0, 10),
        amount: Number(f.amount),
        name: `student:${f.student_id}`,
        feeMonth: f.fee_month,
      }),
    );
  }
  const fundRows = (
    rows: unknown[],
    type: string,
    dateField: string,
    nameField: string,
  ) => {
    for (const r of rows as Record<string, unknown>[]) {
      if (r.kind !== undefined && r.kind !== "received" && type !== "donation" && type !== "other")
        continue;
      const rowType =
        type === "donation" || type === "other"
          ? r.kind === "other"
            ? "other"
            : "donation"
          : type;
      keys.add(
        incomeDuplicateKey({
          type: rowType,
          date: String(r[dateField]).slice(0, 10),
          amount: Number(r.amount),
          name: String(r[nameField] ?? ""),
        }),
      );
    }
  };
  fundRows(zakat.data, "zakat", "record_date", "person_name");
  fundRows(ushr.data, "ushr", "record_date", "person_name");
  fundRows(donations.data, "donation", "donation_date", "donor_name");
  return keys;
}

/** نئی آمدنی قطار کی کلیدیں (نام والی + فیس میں طالب علم شناخت والی) */
export function incomeRowKeys(
  row: IncomeImportRow,
  studentId?: string,
  studentName?: string,
): string[] {
  const keys = [
    incomeDuplicateKey({
      type: row.type,
      date: row.date,
      amount: row.amount,
      name: studentName ?? row.name,
      feeMonth: row.feeMonth || undefined,
    }),
  ];
  if (row.type === "fee" && studentId) {
    keys.push(
      incomeDuplicateKey({
        type: "fee",
        date: row.date,
        amount: row.amount,
        name: `student:${studentId}`,
        feeMonth: row.feeMonth,
      }),
    );
  }
  return keys;
}

/* ---------- اخراجات: موجودہ ریکارڈ کی کلیدیں ---------- */

export async function existingExpenseKeys(
  supabase: ServerClient,
  madrasaId: string,
): Promise<Set<string> | null> {
  const { data, error } = await fetchAllRows(() =>
    supabase
      .from("expenses")
      .select("expense_date, amount, title, category")
      .eq("madrasa_id", madrasaId)
      .eq("status", "active"),
  );
  if (error) return null;
  const keys = new Set<string>();
  for (const e of data as {
    expense_date: string;
    amount: number;
    title: string;
    category: string;
  }[]) {
    keys.add(
      expenseDuplicateKey({
        date: String(e.expense_date).slice(0, 10),
        amount: Number(e.amount),
        title: e.title,
        category: e.category,
      }),
    );
  }
  return keys;
}

export function expenseRowKey(row: ExpenseImportRow): string {
  return expenseDuplicateKey({
    date: row.date,
    amount: row.amount,
    title: row.title,
    category: row.category,
  });
}

/* ---------- نمبر کی گنتی اور اندراج ---------- */

/** میز کی موجودہ گنتی — اگلا نمبر گنتی + 1 (دستی اندراج والا اصول) */
export async function tableCount(
  supabase: ServerClient,
  table: string,
  madrasaId: string,
): Promise<number | null> {
  const { count, error } = await supabase
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("madrasa_id", madrasaId);
  if (error) return null;
  return count ?? 0;
}

export function formatReceipt(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(4, "0")}`;
}

/**
 * ایک قطار ڈالیں؛ نمبر ٹکرا جائے (23505 — دو لوگ ایک ساتھ لکھیں)
 * تو گنتی تازہ کر کے اگلے نمبر سے ایک بار پھر کوشش۔
 * کامیابی پر استعمال شدہ نمبر، ناکامی پر null۔
 */
export async function insertWithNumber(
  supabase: ServerClient,
  table: string,
  madrasaId: string,
  prefix: string,
  numberField: string,
  startCount: number,
  buildRow: (number: string) => Record<string, unknown>,
): Promise<{ number: string; nextCount: number } | null> {
  let count = startCount;
  for (let attempt = 0; attempt < 2; attempt++) {
    const number = formatReceipt(prefix, count + 1);
    const { error } = await supabase
      .from(table)
      .insert(buildRow(number))
      .select("id")
      .single();
    if (!error) return { number, nextCount: count + 1 };
    if ((error as { code?: string }).code !== "23505") return null;
    const fresh = await tableCount(supabase, table, madrasaId);
    if (fresh === null) return null;
    count = fresh;
    void numberField;
  }
  return null;
}
