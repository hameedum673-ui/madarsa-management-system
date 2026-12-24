/**
 * CSV درآمد — آمدنی (فیس، زکوٰۃ، عشر، عطیات) ایک ساتھ
 *
 * دو مرحلے: پہلے پیش نظارہ (کچھ محفوظ نہیں ہوتا)، پھر تصدیق۔
 * تصدیق پر ہر قطار دوبارہ جانچی جاتی ہے — کلائنٹ کے ڈیٹا پر
 * بھروسا نہیں۔ صرف اپنے مدرسے میں؛ ہر قسم کی اپنی اجازت
 * (فیس=income، زکوٰۃ=zakat، عشر=ushr، عطیہ=donations) —
 * عملہ بھی کر سکتا ہے جسے متعلقہ اجازت ہو۔ رسید نمبر دستی
 * اندراج والا ہی اصول: میز کی گنتی + 1 (R-/Z-/U-/D-)۔
 * بند مہینے اور دہرائی ہوئی قطاریں شامل نہیں ہوتیں۔
 */
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getMyAllowedSections,
  isModuleAllowedForMe,
} from "@/lib/permissions";
import { getMyMadrasa, type SectionId } from "@/lib/students";
import { todayInKarachi } from "@/lib/attendance";
import { fetchAllRows } from "@/lib/fetchAll";
import { isLang, t, type Lang } from "@/i18n/dictionary";
import {
  IMPORT_MAX_BYTES,
  parseCsv,
} from "@/lib/csvImport";
import {
  FINANCE_IMPORT_MAX_ROWS,
  INCOME_IMPORT_HEADERS,
  financeHeaderOk,
  validateIncomeImportRow,
  type IncomeImportRow,
  type IncomeImportType,
} from "@/lib/financeImport";
import {
  existingIncomeKeys,
  getClosedMonths,
  incomeRowKeys,
  insertWithNumber,
  tableCount,
  writeFinanceAudit,
} from "@/lib/financeImportServer";

function formLang(formData: FormData): Lang {
  const v =
    typeof formData.get("lang") === "string" ? formData.get("lang") : null;
  return isLang(v) && v !== "en" ? v : "ur";
}

type ServerClient = Awaited<ReturnType<typeof createClient>>;

const TYPE_MODULE: Record<
  IncomeImportType,
  "income" | "zakat" | "ushr" | "donations"
> = {
  fee: "income",
  zakat: "zakat",
  ushr: "ushr",
  donation: "donations",
  other: "donations",
};

const TYPE_TABLE: Record<
  IncomeImportType,
  { table: string; prefix: string }
> = {
  fee: { table: "fee_payments", prefix: "R" },
  zakat: { table: "zakat_records", prefix: "Z" },
  ushr: { table: "ushr_records", prefix: "U" },
  donation: { table: "donations", prefix: "D" },
  other: { table: "donations", prefix: "D" },
};

export interface IncomePreviewRow extends IncomeImportRow {
  studentId: string;
  studentName: string;
}
export interface FinancePreviewErrorRow {
  row: number;
  reason: string;
}
export interface FinancePreviewDuplicateRow {
  row: number;
  name: string;
  amount: number;
  date: string;
}
export type IncomePreviewResult =
  | {
      ok: true;
      valid: IncomePreviewRow[];
      errors: FinancePreviewErrorRow[];
      duplicates: FinancePreviewDuplicateRow[];
      totalRows: number;
      totalAmount: number;
    }
  | { error: string };

interface StudentLite {
  id: string;
  name: string;
  registration_number: string;
  section: string;
}

function foldName(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

async function loadContext(supabase: ServerClient, madrasaId: string) {
  const [allowedSections, closedMonths, existingKeys, studentsRes, modules] =
    await Promise.all([
      getMyAllowedSections(supabase),
      getClosedMonths(supabase, madrasaId),
      existingIncomeKeys(supabase, madrasaId),
      fetchAllRows(() =>
        supabase
          .from("students")
          .select("id, name, registration_number, section")
          .eq("madrasa_id", madrasaId)
          .eq("status", "active"),
      ),
      Promise.all(
        (["income", "zakat", "ushr", "donations"] as const).map(
          async (m) => [m, await isModuleAllowedForMe(supabase, m)] as const,
        ),
      ),
    ]);
  return {
    allowedSections,
    closedMonths,
    existingKeys,
    students: (studentsRes.data ?? []) as StudentLite[],
    studentsError: studentsRes.error,
    moduleAllowed: new Map(modules),
  };
}

type Context = Awaited<ReturnType<typeof loadContext>>;

/** قطاروں کی مکمل جانچ — پیش نظارہ اور تصدیق دونوں یہی استعمال کرتے ہیں */
function checkRows(
  records: string[][],
  lang: Lang,
  ctx: Context,
): {
  valid: IncomePreviewRow[];
  errors: FinancePreviewErrorRow[];
  duplicates: FinancePreviewDuplicateRow[];
} {
  const today = todayInKarachi();
  const valid: IncomePreviewRow[] = [];
  const errors: FinancePreviewErrorRow[] = [];
  const duplicates: FinancePreviewDuplicateRow[] = [];
  const seen = new Set<string>();

  records.forEach((fields, idx) => {
    const rowNumber = idx + 2;
    const checked = validateIncomeImportRow(
      fields,
      rowNumber,
      ctx.allowedSections,
      today,
      ctx.closedMonths ?? new Set(),
    );
    if ("errorKey" in checked) {
      errors.push({ row: rowNumber, reason: t(lang, checked.errorKey) });
      return;
    }
    const r = checked.row;

    if (!ctx.moduleAllowed.get(TYPE_MODULE[r.type])) {
      errors.push({
        row: rowNumber,
        reason: t(lang, "fin_import.err.module_denied"),
      });
      return;
    }

    let studentId = "";
    let studentName = "";
    if (r.type === "fee") {
      let matches: StudentLite[] = [];
      if (r.registrationNumber) {
        const reg = r.registrationNumber.replace(/^0+/, "") || "0";
        matches = ctx.students.filter(
          (s) =>
            (String(s.registration_number).replace(/^0+/, "") || "0") ===
            reg,
        );
      }
      if (matches.length === 0 && r.name) {
        matches = ctx.students.filter(
          (s) => foldName(s.name) === foldName(r.name),
        );
      }
      if (matches.length === 0) {
        errors.push({
          row: rowNumber,
          reason: t(lang, "fin_import.err.student_not_found"),
        });
        return;
      }
      if (matches.length > 1) {
        errors.push({
          row: rowNumber,
          reason: t(lang, "fin_import.err.student_ambiguous"),
        });
        return;
      }
      const student = matches[0];
      if (
        !ctx.allowedSections.has(
          ((student.section ?? "banat") as SectionId) || "banat",
        )
      ) {
        errors.push({
          row: rowNumber,
          reason: t(lang, "fin_import.err.student_section_denied"),
        });
        return;
      }
      studentId = student.id;
      studentName = student.name;
    }

    const keys = incomeRowKeys(r, studentId || undefined, studentName || undefined);
    if (
      keys.some((k) => ctx.existingKeys?.has(k) || seen.has(k))
    ) {
      duplicates.push({
        row: rowNumber,
        name: studentName || r.name,
        amount: r.amount,
        date: r.date,
      });
      return;
    }
    keys.forEach((k) => seen.add(k));
    valid.push({ ...r, studentId, studentName });
  });

  return { valid, errors, duplicates };
}

async function readFileRecords(
  formData: FormData,
  lang: Lang,
): Promise<{ records: string[][] } | { error: string }> {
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
  if (!financeHeaderOk(records[0], INCOME_IMPORT_HEADERS, 6))
    return { error: t(lang, "fin_import.err.bad_header") };
  const data = records.slice(1).filter((r) => r.some((c) => c.trim() !== ""));
  if (data.length === 0) return { error: t(lang, "fin_import.err.no_rows") };
  if (data.length > FINANCE_IMPORT_MAX_ROWS)
    return { error: t(lang, "fin_import.err.too_many") };
  return { records: data };
}

/** پہلا مرحلہ — پیش نظارہ (کچھ محفوظ نہیں ہوتا) */
export async function previewIncomeImport(
  formData: FormData,
): Promise<IncomePreviewResult> {
  const lang = formLang(formData);
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_allowed") };

  const read = await readFileRecords(formData, lang);
  if ("error" in read) return read;

  const ctx = await loadContext(supabase, mine.madrasaId);
  if (!ctx.closedMonths || !ctx.existingKeys || ctx.studentsError)
    return { error: t(lang, "fin_import.err.parse_failed") };
  if (![...ctx.moduleAllowed.values()].some(Boolean))
    return { error: t(lang, "common.not_allowed") };

  const { valid, errors, duplicates } = checkRows(read.records, lang, ctx);
  return {
    ok: true,
    valid,
    errors,
    duplicates,
    totalRows: read.records.length,
    totalAmount: valid.reduce((sum, r) => sum + r.amount, 0),
  };
}

export type IncomeConfirmResult =
  | { ok: true; added: number; skipped: FinancePreviewErrorRow[] }
  | { error: string };

/** دوسرا مرحلہ — درست قطاریں ڈالیں (ہر قطار دوبارہ جانچ کر) */
export async function confirmIncomeImport(
  formData: FormData,
): Promise<IncomeConfirmResult> {
  const lang = formLang(formData);
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_allowed") };

  let rows: IncomePreviewRow[];
  try {
    const raw = formData.get("rows");
    rows = typeof raw === "string" ? (JSON.parse(raw) as IncomePreviewRow[]) : [];
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > FINANCE_IMPORT_MAX_ROWS)
      return { error: t(lang, "fin_import.err.confirm_failed") };
  } catch {
    return { error: t(lang, "fin_import.err.confirm_failed") };
  }

  // کلائنٹ کے ڈیٹا پر بھروسا نہیں — قطاریں اصل شکل میں واپس بنا کر
  // پوری جانچ دوبارہ چلائیں (اجازت، بند مہینہ، دہراؤ، طالب علم)
  const records: string[][] = rows.map((r) => [
    r.type ?? "",
    r.name ?? "",
    r.registrationNumber ?? "",
    r.feeMonth ?? "",
    String(r.amount ?? ""),
    r.date ?? "",
    r.section ?? "",
    r.paymentMethod ?? "",
    r.note ?? "",
  ]);

  const ctx = await loadContext(supabase, mine.madrasaId);
  if (!ctx.closedMonths || !ctx.existingKeys || ctx.studentsError)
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

  // ہر میز کی گنتی ایک بار — پھر نمبر ترتیب سے بڑھتے جائیں
  const counters = new Map<string, number>();
  for (const type of Object.keys(TYPE_TABLE) as IncomeImportType[]) {
    const { table } = TYPE_TABLE[type];
    if (!counters.has(table)) {
      const count = await tableCount(supabase, table, mine.madrasaId);
      if (count === null)
        return { error: t(lang, "fin_import.err.confirm_failed") };
      counters.set(table, count);
    }
  }

  let added = 0;
  for (const r of valid) {
    const { table, prefix } = TYPE_TABLE[r.type];
    const inserted = await insertWithNumber(
      supabase,
      table,
      mine.madrasaId,
      prefix,
      "receipt_number",
      counters.get(table) ?? 0,
      (receiptNumber) => {
        if (r.type === "fee") {
          return {
            madrasa_id: mine.madrasaId,
            student_id: r.studentId,
            receipt_number: receiptNumber,
            fee_month: r.feeMonth,
            amount: r.amount,
            payment_date: r.date,
            payment_method: r.paymentMethod,
            note: r.note || null,
            status: "active",
            received_by: mine.userId,
          };
        }
        if (r.type === "donation" || r.type === "other") {
          return {
            madrasa_id: mine.madrasaId,
            receipt_number: receiptNumber,
            kind: r.type === "other" ? "other" : "donation",
            donor_name: r.name,
            amount: r.amount,
            donation_date: r.date,
            payment_method: r.paymentMethod,
            note: r.note || null,
            section: r.section,
            status: "active",
            created_by: mine.userId,
          };
        }
        return {
          madrasa_id: mine.madrasaId,
          receipt_number: receiptNumber,
          kind: "received",
          person_name: r.name,
          amount: r.amount,
          record_date: r.date,
          payment_method: r.paymentMethod,
          note: r.note || null,
          section: r.section,
          status: "active",
          created_by: mine.userId,
        };
      },
    );
    if (!inserted) {
      skipped.push({
        row: rows[r.row - 2]?.row ?? r.row,
        reason: t(lang, "fin_import.err.save_failed"),
      });
      continue;
    }
    counters.set(table, inserted.nextCount);
    added += 1;
  }

  await writeFinanceAudit(
    supabase,
    mine.madrasaId,
    mine.userId,
    "income_imported",
    { added: String(added), skipped: String(skipped.length) },
  );

  revalidatePath("/departments/income");
  revalidatePath("/departments/income/fees");
  revalidatePath("/departments/income/funds");
  revalidatePath("/");
  return { ok: true, added, skipped };
}
