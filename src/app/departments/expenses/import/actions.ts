/**
 * CSV درآمد — اخراجات ایک ساتھ
 *
 * دو مرحلے: پیش نظارہ → تصدیق (تصدیق پر دوبارہ جانچ)۔
 * صرف اپنے مدرسے میں؛ اخراجات ماڈیول کی اجازت والا ہر صارف
 * (مالک یا عملہ) کر سکتا ہے۔ واؤچر نمبر دستی اندراج والا ہی
 * اصول: گنتی + 1 (V-0001…)۔ بند مہینے اور دہرائی ہوئی قطاریں
 * شامل نہیں ہوتیں۔ تنخواہ والی مد پر وہی تنبیہ جو دستی فارم میں ہے۔
 */
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getMyAllowedSections,
  isModuleAllowedForMe,
} from "@/lib/permissions";
import { getMyMadrasa } from "@/lib/students";
import { todayInKarachi } from "@/lib/attendance";
import { isLang, t, type Lang } from "@/i18n/dictionary";
import { IMPORT_MAX_BYTES, parseCsv } from "@/lib/csvImport";
import {
  EXPENSE_IMPORT_HEADERS,
  FINANCE_IMPORT_MAX_ROWS,
  expenseCategoryList,
  financeHeaderOk,
  validateExpenseImportRow,
  type ExpenseImportRow,
} from "@/lib/financeImport";
import {
  existingExpenseKeys,
  expenseRowKey,
  getClosedMonths,
  insertWithNumber,
  tableCount,
  writeFinanceAudit,
} from "@/lib/financeImportServer";
import type {
  FinancePreviewDuplicateRow,
  FinancePreviewErrorRow,
} from "@/app/departments/income/import/actions";

function formLang(formData: FormData): Lang {
  const v =
    typeof formData.get("lang") === "string" ? formData.get("lang") : null;
  return isLang(v) && v !== "en" ? v : "ur";
}

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type ExpensePreviewResult =
  | {
      ok: true;
      valid: ExpenseImportRow[];
      errors: FinancePreviewErrorRow[];
      duplicates: FinancePreviewDuplicateRow[];
      totalRows: number;
      totalAmount: number;
      hasSalary: boolean;
    }
  | { error: string };

async function canImport(supabase: ServerClient) {
  const mine = await getMyMadrasa(supabase);
  if (!mine) return null;
  if (!(await isModuleAllowedForMe(supabase, "expenses"))) return null;
  return mine;
}

async function loadContext(supabase: ServerClient, madrasaId: string) {
  const [allowedSections, closedMonths, existingKeys] = await Promise.all([
    getMyAllowedSections(supabase),
    getClosedMonths(supabase, madrasaId),
    existingExpenseKeys(supabase, madrasaId),
  ]);
  return { allowedSections, closedMonths, existingKeys };
}

type Context = Awaited<ReturnType<typeof loadContext>>;

function checkRows(records: string[][], lang: Lang, ctx: Context) {
  const today = todayInKarachi();
  const valid: ExpenseImportRow[] = [];
  const errors: FinancePreviewErrorRow[] = [];
  const duplicates: FinancePreviewDuplicateRow[] = [];
  const seen = new Set<string>();

  records.forEach((fields, idx) => {
    const rowNumber = idx + 2;
    const checked = validateExpenseImportRow(
      fields,
      rowNumber,
      ctx.allowedSections,
      today,
      ctx.closedMonths ?? new Set(),
    );
    if ("errorKey" in checked) {
      const reason =
        checked.errorKey === "fin_import.err.category_invalid"
          ? `${t(lang, checked.errorKey)} ${t(lang, "fin_import.categories")} ${expenseCategoryList()}`
          : t(lang, checked.errorKey);
      errors.push({ row: rowNumber, reason });
      return;
    }
    const r = checked.row;
    const key = expenseRowKey(r);
    if (ctx.existingKeys?.has(key) || seen.has(key)) {
      duplicates.push({
        row: rowNumber,
        name: r.title,
        amount: r.amount,
        date: r.date,
      });
      return;
    }
    seen.add(key);
    valid.push(r);
  });

  return { valid, errors, duplicates };
}

/** پہلا مرحلہ — پیش نظارہ (کچھ محفوظ نہیں ہوتا) */
export async function previewExpenseImport(
  formData: FormData,
): Promise<ExpensePreviewResult> {
  const lang = formLang(formData);
  const supabase = await createClient();
  const mine = await canImport(supabase);
  if (!mine) return { error: t(lang, "common.not_allowed") };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { error: t(lang, "fin_import.err.no_file") };
  if (file.size > IMPORT_MAX_BYTES)
    return { error: t(lang, "fin_import.err.file_big") };
  let text: string;
  try {
    text = await file.text();
  } catch {
    return { error: t(lang, "fin_import.err.parse_failed") };
  }
  const records = parseCsv(text);
  if (records.length === 0) return { error: t(lang, "fin_import.err.no_rows") };
  if (!financeHeaderOk(records[0], EXPENSE_IMPORT_HEADERS, 6))
    return { error: t(lang, "fin_import.err.bad_header") };
  const data = records.slice(1).filter((r) => r.some((c) => c.trim() !== ""));
  if (data.length === 0) return { error: t(lang, "fin_import.err.no_rows") };
  if (data.length > FINANCE_IMPORT_MAX_ROWS)
    return { error: t(lang, "fin_import.err.too_many") };

  const ctx = await loadContext(supabase, mine.madrasaId);
  if (!ctx.closedMonths || !ctx.existingKeys)
    return { error: t(lang, "fin_import.err.parse_failed") };

  const { valid, errors, duplicates } = checkRows(data, lang, ctx);
  return {
    ok: true,
    valid,
    errors,
    duplicates,
    totalRows: data.length,
    totalAmount: valid.reduce((sum, r) => sum + r.amount, 0),
    hasSalary: valid.some((r) => r.category === "salary"),
  };
}

export type ExpenseConfirmResult =
  | { ok: true; added: number; skipped: FinancePreviewErrorRow[] }
  | { error: string };

/** دوسرا مرحلہ — درست قطاریں ڈالیں (ہر قطار دوبارہ جانچ کر) */
export async function confirmExpenseImport(
  formData: FormData,
): Promise<ExpenseConfirmResult> {
  const lang = formLang(formData);
  const supabase = await createClient();
  const mine = await canImport(supabase);
  if (!mine) return { error: t(lang, "common.not_allowed") };

  let rows: ExpenseImportRow[];
  try {
    const raw = formData.get("rows");
    rows = typeof raw === "string" ? (JSON.parse(raw) as ExpenseImportRow[]) : [];
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > FINANCE_IMPORT_MAX_ROWS)
      return { error: t(lang, "fin_import.err.confirm_failed") };
  } catch {
    return { error: t(lang, "fin_import.err.confirm_failed") };
  }

  const records: string[][] = rows.map((r) => [
    r.date ?? "",
    r.category ?? "",
    r.title ?? "",
    String(r.amount ?? ""),
    r.section ?? "",
    r.paymentMethod ?? "",
    r.note ?? "",
  ]);

  const ctx = await loadContext(supabase, mine.madrasaId);
  if (!ctx.closedMonths || !ctx.existingKeys)
    return { error: t(lang, "fin_import.err.confirm_failed") };

  const { valid, errors, duplicates } = checkRows(records, lang, ctx);
  const skipped: FinancePreviewErrorRow[] = [
    ...errors.map((e) => ({
      row: rows[e.row - 2]?.row ?? e.row,
      reason: e.reason,
    })),
    ...duplicates.map((d) => ({
      row: rows[d.row - 2]?.row ?? d.row,
      reason: t(lang, "fin_import.dup_reason"),
    })),
  ];

  let counter = await tableCount(supabase, "expenses", mine.madrasaId);
  if (counter === null)
    return { error: t(lang, "fin_import.err.confirm_failed") };

  let added = 0;
  for (const r of valid) {
    const inserted = await insertWithNumber(
      supabase,
      "expenses",
      mine.madrasaId,
      "V",
      "voucher_number",
      counter,
      (voucherNumber) => ({
        madrasa_id: mine.madrasaId,
        voucher_number: voucherNumber,
        title: r.title,
        category: r.category,
        amount: r.amount,
        expense_date: r.date,
        payment_method: r.paymentMethod,
        note: r.note || null,
        section: r.section,
        status: "active",
        created_by: mine.userId,
      }),
    );
    if (!inserted) {
      skipped.push({
        row: rows[r.row - 2]?.row ?? r.row,
        reason: t(lang, "fin_import.err.save_failed"),
      });
      continue;
    }
    counter = inserted.nextCount;
    added += 1;
  }

  await writeFinanceAudit(
    supabase,
    mine.madrasaId,
    mine.userId,
    "expenses_imported",
    { added: String(added), skipped: String(skipped.length) },
  );

  revalidatePath("/departments/expenses");
  revalidatePath("/departments/income");
  revalidatePath("/");
  return { ok: true, added, skipped };
}
