/**
 * مرحلہ 22 — طلبہ کے اخراجات کے Server Actions (اضافہ / منسوخی)
 * ہر کام سرور پر جانچا جاتا ہے؛ RLS پالیسیاں بھی ہر لکھنے پر لاگو ہوتی ہیں۔
 * غلط اندراج کبھی حذف نہیں ہوتا — صرف منسوخ ہوتا ہے (فیس والا ہی اصول)۔
 */
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getMyAllowedSections,
  isModuleAllowedForMe,
} from "@/lib/permissions";
import { t, isLang, type Lang } from "@/i18n/dictionary";
import { getMyMadrasa,
  type SectionId,
} from "@/lib/students";
import {
  isMonthClosed,
  monthOfDate,
} from "@/lib/monthClosing";
import { todayInKarachi } from "@/lib/attendance";
import {
  STUDENT_EXPENSE_CATEGORIES,
  type StudentExpenseCategory,
} from "@/lib/studentExpenses";
import {
  PAYMENT_METHODS,
  type PaymentMethod,
} from "@/lib/fees";
import { parseNumber } from "@/lib/parseNumber";

type ActionResult = { ok: true; id?: string } | { error: string };

// مرحلہ 121 — فارم کے چھپے ہوئے خانے سے زبان (نہ ملی تو اردو)
function formLang(formData: FormData): Lang {
  const v =
    typeof formData.get("lang") === "string" ? formData.get("lang") : null;
  return isLang(v) && v !== "en" ? v : "ur";
}

function clean(value: FormDataEntryValue | null, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

interface ExpenseFields {
  studentId: string;
  category: StudentExpenseCategory;
  amount: number;
  expenseDate: string;
  paymentMethod: PaymentMethod;
  note: string;
}

/** فارم کی جانچ — غلط ہو تو غلطی، درست ہو تو صاف شدہ کھیت */
function validateFields(
  formData: FormData,
): { fields: ExpenseFields } | { error: string } {
  const lang = formLang(formData);
  const studentId = clean(formData.get("student_id"), 50);
  const category = clean(formData.get("category"), 20);
  const amountRaw = clean(formData.get("amount"), 20);
  const amount = parseNumber(amountRaw);
  const expenseDate = clean(formData.get("expense_date"), 10);
  const paymentMethod = clean(formData.get("payment_method"), 20);
  const note = clean(formData.get("note"), 500);

  if (!studentId)
    return { error: t(lang, "welfare.err.student_required") };
  if (!STUDENT_EXPENSE_CATEGORIES.includes(category as StudentExpenseCategory))
    return { error: t(lang, "studentexp.err.kind_invalid") };
  if (!Number.isInteger(amount) || amount < 1 || amount > 10000000)
    return { error: t(lang, "funds.err.amount_invalid") };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate))
    return { error: t(lang, "funds.err.date_invalid") };
  if (expenseDate > todayInKarachi())
    return { error: t(lang, "funds.err.date_future") };
  if (!PAYMENT_METHODS.includes(paymentMethod as PaymentMethod))
    return { error: t(lang, "exp.err.method_invalid") };

  return {
    fields: {
      studentId,
      category: category as StudentExpenseCategory,
      amount,
      expenseDate,
      paymentMethod: paymentMethod as PaymentMethod,
      note,
    },
  };
}

/** آڈٹ لاگ میں اندراج — ناکام ہو تو اصل کام نہیں رکتا */
async function writeAudit(
  supabase: Awaited<ReturnType<typeof createClient>>,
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

/** نیا خرچ — ریکارڈ نمبر خودکار (SE-0001…) */
export async function addStudentExpense(
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const checked = validateFields(formData);
  if ("error" in checked) return { error: checked.error };
  const f = checked.fields;

  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "student-exp"))) {
    return { error: t(lang, "common.not_allowed") };
  }

  // مرحلہ 39 — بند مہینے کا خرچ درج نہیں ہو سکتا
  if (
    await isMonthClosed(supabase, mine.madrasaId, monthOfDate(f.expenseDate))
  ) {
    return { error: t(lang, "common.closed_month") };
  }

  // طالبہ اسی مدرسے کی اور فعال ہونی چاہیے
  const { data: student } = await supabase
    .from("students")
    .select("id, name, section")
    .eq("id", f.studentId)
    .eq("madrasa_id", mine.madrasaId)
    .eq("status", "active")
    .single();
  if (!student)
    return { error: t(lang, "welfare.err.student_not_found") };
  // مرحلہ 54 — بند شعبے کی طالبہ کا خرچ درج نہیں ہو سکے گا
  const allowedSections = await getMyAllowedSections(supabase);
  if (
    !allowedSections.has(
      ((student as { section?: string | null }).section ?? "banat") as SectionId,
    )
  )
    return { error: t(lang, "studentexp.err.section_denied") };

  // ریکارڈ نمبر: اس مدرسے کے طلبہ کے اخراجات کی گنتی + 1
  const { count } = await supabase
    .from("student_expenses")
    .select("id", { count: "exact", head: true })
    .eq("madrasa_id", mine.madrasaId);
  const recordNumber = `SE-${String((count ?? 0) + 1).padStart(4, "0")}`;

  // تنخواہوں والا طریقہ — پہلے جڑا ہوا واؤچر بنائیں (زمرہ "دیگر") تاکہ رقم بیلنس میں آئے
  const { count: expCount } = await supabase
    .from("expenses")
    .select("id", { count: "exact", head: true })
    .eq("madrasa_id", mine.madrasaId);
  const voucherNumber = `V-${String((expCount ?? 0) + 1).padStart(4, "0")}`;
  const expenseTitle = `طلبہ کا خرچ — ${student.name as string} — ${t("ur", `studentexp.cat.${f.category}`)} — ${recordNumber}`;
  const { data: expense, error: expenseError } = await supabase
    .from("expenses")
    .insert({
      madrasa_id: mine.madrasaId,
      voucher_number: voucherNumber,
      title: expenseTitle,
      category: "other",
      section: (student.section as string | null) ?? "banat",
      amount: f.amount,
      expense_date: f.expenseDate,
      payment_method: f.paymentMethod,
      note: f.note || null,
      status: "active",
      created_by: mine.userId,
    })
    .select("id")
    .single();
  if (expenseError || !expense) {
    if ((expenseError as { code?: string } | null)?.code === "23505") {
      return { error: t(lang, "exp.err.voucher_clash") };
    }
    return { error: t(lang, "funds.err.save_failed") };
  }
  const expenseId = expense.id as string;

  const { data, error } = await supabase
    .from("student_expenses")
    .insert({
      madrasa_id: mine.madrasaId,
      student_id: f.studentId,
      record_number: recordNumber,
      category: f.category,
      amount: f.amount,
      expense_date: f.expenseDate,
      note: f.note || null,
      expense_id: expenseId,
      status: "active",
      created_by: mine.userId,
    })
    .select("id")
    .single();

  if (error || !data) {
    // ریکارڈ محفوظ نہ ہوا تو جڑا ہوا واؤچر بھی منسوخ کر دیں
    await supabase
      .from("expenses")
      .update({ status: "voided", updated_at: new Date().toISOString() })
      .eq("id", expenseId)
      .eq("madrasa_id", mine.madrasaId)
      .eq("status", "active");
    // ریکارڈ نمبر دو بار بن جائے تو صاف غلطی
    if ((error as { code?: string } | null)?.code === "23505") {
      return { error: t(lang, "welfare.err.record_clash") };
    }
    return { error: t(lang, "funds.err.save_failed") };
  }

  await writeAudit(
    supabase,
    mine.madrasaId,
    mine.userId,
    "student_expense_created",
    {
      student_expense_id: data.id as string,
      record_number: recordNumber,
      category: f.category,
      voucher_number: voucherNumber,
    },
  );

  revalidatePath("/departments/student-exp");
  revalidatePath("/departments/expenses");
  revalidatePath("/departments/monthly");
  revalidatePath("/");
  return { ok: true, id: data.id as string };
}

/** غلط اندراج منسوخ کریں — ریکارڈ رہتا ہے، رقم کل سے نکل جاتی ہے */
export async function voidStudentExpense(
  id: string,
  lang: Lang = "ur",
): Promise<ActionResult> {
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "student-exp"))) {
    return { error: t(lang, "common.not_allowed") };
  }

  // مرحلہ 39 — بند مہینے کا خرچ منسوخ نہیں ہو سکتا
  const { data: row } = await supabase
    .from("student_expenses")
    .select("expense_date, expense_id, students(section)")
    .eq("id", id)
    .eq("madrasa_id", mine.madrasaId)
    .eq("status", "active")
    .maybeSingle();
  if (
    row &&
    (await isMonthClosed(
      supabase,
      mine.madrasaId,
      monthOfDate(row.expense_date as string),
    ))
  ) {
    return { error: t(lang, "common.closed_month") };
  }
  // بند شعبے کے طالب علم کا خرچ منسوخ نہیں ہو سکے گا
  const voidStudent = (
    row as unknown as {
      students?: { section?: string | null } | { section?: string | null }[] | null;
    } | null
  )?.students;
  const voidSection = Array.isArray(voidStudent)
    ? voidStudent[0]?.section
    : voidStudent?.section;
  const allowedSections = await getMyAllowedSections(supabase);
  if (!row || !allowedSections.has((voidSection ?? "banat") as SectionId))
    return { error: t(lang, "studentexp.err.section_denied") };

  const { data, error } = await supabase
    .from("student_expenses")
    .update({ status: "voided", updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("madrasa_id", mine.madrasaId)
    .eq("status", "active")
    .select("id, record_number")
    .single();

  if (error || !data) {
    return { error: t(lang, "welfare.err.void_failed") };
  }

  // جڑا ہوا واؤچر بھی منسوخ کریں (پرانے ریکارڈوں میں جڑا واؤچر نہیں ہوتا)
  if (row?.expense_id) {
    await supabase
      .from("expenses")
      .update({ status: "voided", updated_at: new Date().toISOString() })
      .eq("id", row.expense_id as string)
      .eq("madrasa_id", mine.madrasaId)
      .eq("status", "active");
  }

  await writeAudit(
    supabase,
    mine.madrasaId,
    mine.userId,
    "student_expense_voided",
    {
      student_expense_id: data.id as string,
      record_number: data.record_number as string,
    },
  );

  revalidatePath("/departments/student-exp");
  revalidatePath(`/departments/student-exp/${id}`);
  revalidatePath("/departments/expenses");
  revalidatePath("/departments/monthly");
  revalidatePath("/");
  return { ok: true };
}
