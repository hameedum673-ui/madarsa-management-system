/**
 * مرحلہ 50 — تنخواہوں کے Server Actions (مقررہ تنخواہ / ادائیگی / منسوخی)
 * ہر کام سرور پر جانچا جاتا ہے؛ RLS پالیسیاں بھی ہر لکھنے پر لاگو ہوتی ہیں۔
 * تنخواہیں صرف ایڈمن کے لیے ہیں — ہر action پہلے ایڈمن ہونے کی جانچ کرتا ہے۔
 * تنخواہ دیتے ہی اخراجات میں خودکار واؤچر بنتا ہے (قسم "تنخواہ")، اس لیے
 * بیلنس اور ماہانہ حساب میں تنخواہ خودبخود شامل ہو جاتی ہے — دوہرا حساب نہیں۔
 * غلط ادائیگی کبھی حذف نہیں ہوتی — صرف منسوخ ہوتی ہے (اور اس سے جڑا واؤچر بھی)۔
 */
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { t, isLang, type Lang } from "@/i18n/dictionary";
import { getMyMadrasa } from "@/lib/students";
import { isMadrasaOwner } from "@/lib/approval";
import { isMonthClosed, monthOfDate } from "@/lib/monthClosing";
import { todayInKarachi } from "@/lib/attendance";
import {
  PAYMENT_METHODS,
  currentMonthInKarachi,
  isValidMonth,
  type PaymentMethod,
} from "@/lib/fees";
import {
  SALARY_PERSON_TYPES,
  salaryMonthLabel,
  type SalaryPersonType,
} from "@/lib/salaries";
import {
  currentHijriMonth,
  formatHijriMonth,
  isValidHijriMonth,
} from "@/lib/hijri";
import { getSalaryCalendar } from "@/lib/salaryCalendar";
import {
  allocateDeduction,
  outstandingTotal,
  restoredDeducted,
  type AdvanceAllocation,
} from "@/lib/salaryAdvance";
import { parseNumber } from "@/lib/parseNumber";

type ActionResult = { ok: true; id?: string } | { error: string };

// مرحلہ 114 — فارم کے چھپے ہوئے خانے سے زبان (نہ ملی تو اردو)
function formLang(formData: FormData): Lang {
  const v =
    typeof formData.get("lang") === "string" ? formData.get("lang") : null;
  return isLang(v) && v !== "en" ? v : "ur";
}

function clean(value: FormDataEntryValue | null, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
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

/** شخص کا نام اور حالت دیکھیں — استاد یا عملہ، اپنے مدرسے کا فعال */
async function getPerson(
  supabase: Awaited<ReturnType<typeof createClient>>,
  madrasaId: string,
  personType: SalaryPersonType,
  personId: string,
): Promise<{ name: string; section: string | null } | null> {
  const table = personType === "teacher" ? "teachers" : "staff";
  const { data } = await supabase
    .from(table)
    .select("name, section")
    .eq("id", personId)
    .eq("madrasa_id", madrasaId)
    .eq("status", "active")
    .maybeSingle();
  return (data as { name: string; section: string | null } | null) ?? null;
}

/** مقررہ تنخواہ طے کریں — خالی رقم کا مطلب ہے مقررہ تنخواہ ختم */
export async function setMonthlySalary(
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const personType = clean(formData.get("person_type"), 20);
  const personId = clean(formData.get("person_id"), 40);
  const amountRaw = clean(formData.get("amount"), 20);
  const amount = amountRaw === "" ? null : parseNumber(amountRaw);

  if (!SALARY_PERSON_TYPES.includes(personType as SalaryPersonType))
    return { error: t(lang, "sal.err.person_invalid") };
  if (!personId) return { error: t(lang, "sal.err.person_required") };
  if (
    amount !== null &&
    (!Number.isInteger(amount) || amount < 1 || amount > 10000000)
  )
    return { error: t(lang, "exp.err.amount_invalid") };

  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isMadrasaOwner(supabase)))
    return { error: t(lang, "sal.err.only_admin_set") };

  const person = await getPerson(
    supabase,
    mine.madrasaId,
    personType as SalaryPersonType,
    personId,
  );
  if (!person) return { error: t(lang, "sal.err.person_not_found") };

  const table = personType === "teacher" ? "teachers" : "staff";
  const { error } = await supabase
    .from(table)
    .update({ monthly_salary: amount })
    .eq("id", personId)
    .eq("madrasa_id", mine.madrasaId);
  if (error) return { error: t(lang, "funds.err.save_failed") };

  await writeAudit(supabase, mine.madrasaId, mine.userId, "salary_set", {
    person_type: personType,
    person_name: person.name,
    monthly_salary: amount === null ? "ختم" : String(amount),
  });

  revalidatePath("/departments/salaries");
  revalidatePath("/departments/salaries/set");
  return { ok: true };
}

interface SalaryFields {
  personType: SalaryPersonType;
  personId: string;
  salaryMonth: string;
  /** مرحلہ 87 — ہجری مہینہ "1447-06"؛ خالی ہو تو عیسوی حساب */
  hijriMonth: string;
  paymentDate: string;
  amount: number;
  advanceDeduction: number;
  paymentMethod: PaymentMethod;
  note: string;
}

/** فارم کی جانچ — غلط ہو تو اردو غلطی، درست ہو تو صاف شدہ کھیت */
function validateFields(
  formData: FormData,
): { fields: SalaryFields } | { error: string } {
  const lang = formLang(formData);
  const personType = clean(formData.get("person_type"), 20);
  const personId = clean(formData.get("person_id"), 40);
  const salaryMonth = clean(formData.get("salary_month"), 10);
  const hijriMonth = clean(formData.get("hijri_month"), 10);
  const paymentDate = clean(formData.get("payment_date"), 10);
  const amountRaw = clean(formData.get("amount"), 20);
  const amount = parseNumber(amountRaw);
  const deductionRaw = clean(formData.get("advance_deduction"), 20);
  const advanceDeduction = deductionRaw === "" ? 0 : parseNumber(deductionRaw);
  const paymentMethod = clean(formData.get("payment_method"), 20);
  const note = clean(formData.get("note"), 500);

  if (!SALARY_PERSON_TYPES.includes(personType as SalaryPersonType))
    return { error: t(lang, "sal.err.person_invalid") };
  if (!personId) return { error: t(lang, "sal.err.person_required") };
  if (hijriMonth) {
    // ہجری حالت — عیسوی مہینہ ادائیگی کی تاریخ سے بنے گا (نیچے)
    if (!isValidHijriMonth(hijriMonth))
      return { error: t(lang, "sal.err.month_invalid") };
  } else {
    if (!isValidMonth(salaryMonth))
      return { error: t(lang, "sal.err.month_invalid") };
    if (salaryMonth > currentMonthInKarachi())
      return { error: t(lang, "sal.err.month_future") };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate))
    return { error: t(lang, "exp.err.date_invalid") };
  if (paymentDate > todayInKarachi())
    return { error: t(lang, "exp.err.date_future") };
  if (!Number.isInteger(amount) || amount < 1 || amount > 10000000)
    return { error: t(lang, "exp.err.amount_invalid") };
  if (
    !Number.isInteger(advanceDeduction) ||
    advanceDeduction < 0 ||
    advanceDeduction > amount
  )
    return { error: t(lang, "advance.err.deduction_invalid") };
  if (!PAYMENT_METHODS.includes(paymentMethod as PaymentMethod))
    return { error: t(lang, "exp.err.method_invalid") };

  return {
    fields: {
      personType: personType as SalaryPersonType,
      personId,
      salaryMonth,
      hijriMonth,
      paymentDate,
      amount,
      advanceDeduction,
      paymentMethod: paymentMethod as PaymentMethod,
      note,
    },
  };
}

/** تنخواہ دیں — ساتھ ہی اخراجات میں خودکار واؤچر بنتا ہے */
export async function addSalaryPayment(
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const checked = validateFields(formData);
  if ("error" in checked) return { error: checked.error };
  const f = checked.fields;

  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isMadrasaOwner(supabase)))
    return { error: t(lang, "sal.err.only_admin_pay") };

  const person = await getPerson(
    supabase,
    mine.madrasaId,
    f.personType,
    f.personId,
  );
  if (!person) return { error: t(lang, "sal.err.person_not_found") };

  // مرحلہ 87 — ہجری حالت: آنے والے ہجری مہینے کی تنخواہ نہیں؛
  // salary_month میں ادائیگی والا عیسوی مہینہ رہے گا تاکہ اخراجات اور
  // ماہانہ حساب ویسے ہی چلیں۔ اصل مہینہ hijri_month میں محفوظ ہوگا۔
  if (f.hijriMonth) {
    const setting = await getSalaryCalendar(supabase, mine.madrasaId);
    if (f.hijriMonth > currentHijriMonth(setting.hijriOffset))
      return { error: t(lang, "sal.err.month_future") };
    f.salaryMonth = monthOfDate(f.paymentDate);
  }
  const monthLabel = salaryMonthLabel(
    { salary_month: f.salaryMonth, hijri_month: f.hijriMonth || null },
    lang === "ar" ? "ar" : "ur",
  );

  // مرحلہ 39 — بند مہینے کی تنخواہ نہیں دی جا سکتی
  if (
    !f.hijriMonth &&
    (await isMonthClosed(supabase, mine.madrasaId, f.salaryMonth))
  ) {
    return { error: t(lang, "common.closed_month") };
  }
  if (
    await isMonthClosed(
      supabase,
      mine.madrasaId,
      monthOfDate(f.paymentDate),
    )
  ) {
    return { error: t(lang, "common.closed_month") };
  }

  // ایک شخص کی ایک مہینے کی تنخواہ صرف ایک بار — ہجری حالت میں
  // جانچ ہجری مہینے پر، عیسوی حالت میں عیسوی مہینے پر (پرانے ریکارڈ
  // کا hijri_month خالی ہوتا ہے، اس لیے وہ اس جانچ میں نہیں آتے)
  const dupQuery = supabase
    .from("salary_payments")
    .select("id")
    .eq("madrasa_id", mine.madrasaId)
    .eq("person_type", f.personType)
    .eq("person_id", f.personId)
    .eq("status", "active");
  const { data: existing, error: dupError } = await (
    f.hijriMonth
      ? dupQuery.eq("hijri_month", f.hijriMonth)
      : dupQuery.eq("salary_month", f.salaryMonth).is("hijri_month", null)
  ).maybeSingle();
  if (dupError && f.hijriMonth) {
    const code = (dupError as { code?: string }).code;
    if (code === "42703" || code === "PGRST204")
      return { error: t(lang, "sal.err.sql_first") };
  }
  if (existing) {
    return {
      error: t(lang, "sal.err.already_paid", { month: monthLabel }),
    };
  }

  // مرحلہ 80 — پیشگی کٹوتی: بقایا دیکھیں، تقسیم پرانی پیشگی سے پہلے
  let allocations: AdvanceAllocation[] = [];
  let advanceRows: {
    id: string;
    amount: number;
    deducted_amount: number;
    status: string;
  }[] = [];
  if (f.advanceDeduction > 0) {
    const { data: advData, error: advError } = await supabase
      .from("salary_advances")
      .select("id, amount, deducted_amount, status")
      .eq("madrasa_id", mine.madrasaId)
      .eq("person_type", f.personType)
      .eq("person_id", f.personId)
      .eq("status", "active")
      .order("advance_date", { ascending: true })
      .order("created_at", { ascending: true });
    if (advError) {
      const code = (advError as { code?: string }).code;
      if (code === "42P01" || code === "PGRST204" || code === "PGRST205")
        return { error: t(lang, "advance.err.sql_first") };
      return { error: t(lang, "funds.err.save_failed") };
    }
    advanceRows = (advData ?? []) as typeof advanceRows;
    if (outstandingTotal(advanceRows) < f.advanceDeduction)
      return { error: t(lang, "advance.err.deduction_invalid") };
    allocations = allocateDeduction(advanceRows, f.advanceDeduction);
  }
  const netAmount = f.amount - f.advanceDeduction;

  // پہلے جڑا ہوا واؤچر بنائیں (قسم "تنخواہ") — کٹوتی ہو تو صرف باقی رقم کا،
  // کیونکہ پیشگی کا خرچ پہلے ہی لکھا جا چکا ہے (دوہرا حساب نہیں)
  const { count } = await supabase
    .from("expenses")
    .select("id", { count: "exact", head: true })
    .eq("madrasa_id", mine.madrasaId);
  const voucherNumber = `V-${String((count ?? 0) + 1).padStart(4, "0")}`;
  const expenseTitle = `تنخواہ — ${person.name} — ${monthLabel}`;
  let expenseId: string | null = null;
  if (netAmount > 0) {
    const { data: expense, error: expenseError } = await supabase
      .from("expenses")
      .insert({
        madrasa_id: mine.madrasaId,
        voucher_number: voucherNumber,
        title: expenseTitle,
        category: "salary",
        // مرحلہ 62 — تنخواہ کا واؤچر اس شخص کے شعبے کا ہوتا ہے
        section: person.section ?? "banat",
        amount: netAmount,
        expense_date: f.paymentDate,
        payment_method: f.paymentMethod,
        note:
          f.advanceDeduction > 0
            ? `کل تنخواہ ${f.amount}، پیشگی کٹوتی ${f.advanceDeduction}${f.note ? ` — ${f.note}` : ""}`
            : f.note || null,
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
    expenseId = expense.id as string;
  }

  const paymentRow = {
    madrasa_id: mine.madrasaId,
    person_type: f.personType,
    person_id: f.personId,
    salary_month: f.salaryMonth,
    ...(f.hijriMonth ? { hijri_month: f.hijriMonth } : {}),
    payment_date: f.paymentDate,
    amount: f.amount,
    payment_method: f.paymentMethod,
    note: f.note || null,
    expense_id: expenseId,
    status: "active",
    created_by: mine.userId,
  };
  let { data, error } = await supabase
    .from("salary_payments")
    .insert({
      ...paymentRow,
      advance_deduction: f.advanceDeduction,
      advance_allocations: allocations,
    })
    .select("id")
    .single();
  // SQL 080 سے پہلے: کٹوتی نہ ہو تو پرانے طریقے سے محفوظ کریں
  if (
    error &&
    f.advanceDeduction === 0 &&
    ((error as { code?: string }).code === "PGRST204" ||
      (error as { code?: string }).code === "42703")
  ) {
    ({ data, error } = await supabase
      .from("salary_payments")
      .insert(paymentRow)
      .select("id")
      .single());
  }

  if (error || !data) {
    // تنخواہ محفوظ نہ ہوئی تو جڑا ہوا واؤچر بھی منسوخ کر دیں
    if (expenseId)
      await supabase
        .from("expenses")
        .update({ status: "voided", updated_at: new Date().toISOString() })
        .eq("id", expenseId)
      .eq("madrasa_id", mine.madrasaId)
      .eq("status", "active");
    const errCode = (error as { code?: string } | null)?.code;
    if (
      f.hijriMonth &&
      (errCode === "42703" || errCode === "PGRST204")
    ) {
      return { error: t(lang, "sal.err.sql_first") };
    }
    if (errCode === "23505") {
      return {
        error: t(lang, "sal.err.already_paid", { month: monthLabel }),
      };
    }
    return { error: t(lang, "funds.err.save_failed") };
  }

  // مرحلہ 80 — کٹوتی پیشگیوں پر لکھیں (پرانی پہلے)
  for (const alloc of allocations) {
    const adv = advanceRows.find((a) => a.id === alloc.advance_id);
    if (!adv) continue;
    await supabase
      .from("salary_advances")
      .update({
        deducted_amount: adv.deducted_amount + alloc.amount,
        updated_at: new Date().toISOString(),
      })
      .eq("id", alloc.advance_id)
      .eq("madrasa_id", mine.madrasaId);
  }

  await writeAudit(supabase, mine.madrasaId, mine.userId, "salary_created", {
    person_type: f.personType,
    person_name: person.name,
    salary_month: f.salaryMonth,
    ...(f.hijriMonth
      ? { hijri_month: formatHijriMonth(f.hijriMonth) }
      : {}),
    voucher_number: voucherNumber,
  });

  revalidatePath("/departments/salaries");
  revalidatePath("/departments/salaries/advances");
  revalidatePath("/departments/expenses");
  revalidatePath("/departments/monthly");
  revalidatePath("/");
  return { ok: true, id: data.id as string };
}

/** غلط ادائیگی منسوخ کریں — جڑا ہوا واؤچر بھی منسوخ ہوتا ہے */
export async function voidSalaryPayment(
  id: string,
  lang: Lang,
): Promise<ActionResult> {
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isMadrasaOwner(supabase)))
    return { error: t(lang, "sal.err.only_admin_void") };

  let { data: row } = await supabase
    .from("salary_payments")
    .select(
      "salary_month, payment_date, expense_id, person_type, person_id, amount, advance_allocations",
    )
    .eq("id", id)
    .eq("madrasa_id", mine.madrasaId)
    .eq("status", "active")
    .maybeSingle();
  if (!row) {
    // SQL 080 سے پہلے کی ادائیگی — کٹوتی والا کھیت نہیں ہے
    ({ data: row } = await supabase
      .from("salary_payments")
      .select(
        "salary_month, payment_date, expense_id, person_type, person_id, amount",
      )
      .eq("id", id)
      .eq("madrasa_id", mine.madrasaId)
      .eq("status", "active")
      .maybeSingle());
  }
  if (!row) {
    return { error: t(lang, "sal.err.void_not_found") };
  }

  // مرحلہ 39 — بند مہینے کی ادائیگی منسوخ نہیں ہو سکتی: تنخواہ والا
  // مہینہ بھی اور ادائیگی والا مہینہ بھی (جڑا واؤچر ادائیگی کی تاریخ
  // کا ہے، اس لیے اس مہینے کا حساب بھی بدلتا ہے)
  if (
    (await isMonthClosed(
      supabase,
      mine.madrasaId,
      row.salary_month as string,
    )) ||
    (await isMonthClosed(
      supabase,
      mine.madrasaId,
      monthOfDate(row.payment_date as string),
    ))
  ) {
    return { error: t(lang, "common.closed_month") };
  }

  const { data, error } = await supabase
    .from("salary_payments")
    .update({ status: "voided", updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("madrasa_id", mine.madrasaId)
    .eq("status", "active")
    .select("id")
    .single();
  if (error || !data) {
    return { error: t(lang, "sal.err.void_failed") };
  }

  // جڑا ہوا واؤچر بھی منسوخ کریں (اگر ابھی فعال ہے)
  if (row.expense_id) {
    await supabase
      .from("expenses")
      .update({ status: "voided", updated_at: new Date().toISOString() })
      .eq("id", row.expense_id as string)
      .eq("madrasa_id", mine.madrasaId)
      .eq("status", "active");
  }

  // مرحلہ 80 — کٹوتی واپس لگائیں تاکہ پیشگی کا بقایا بحال ہو جائے
  const allocations = (
    (row as { advance_allocations?: AdvanceAllocation[] }).advance_allocations ??
    []
  ) as AdvanceAllocation[];
  for (const alloc of allocations) {
    const { data: adv } = await supabase
      .from("salary_advances")
      .select("id, deducted_amount")
      .eq("id", alloc.advance_id)
      .eq("madrasa_id", mine.madrasaId)
      .maybeSingle();
    if (!adv) continue;
    await supabase
      .from("salary_advances")
      .update({
        deducted_amount: restoredDeducted(
          adv as { id: string; deducted_amount: number },
          allocations,
        ),
        updated_at: new Date().toISOString(),
      })
      .eq("id", alloc.advance_id)
      .eq("madrasa_id", mine.madrasaId);
  }

  const person = await getPerson(
    supabase,
    mine.madrasaId,
    row.person_type as SalaryPersonType,
    row.person_id as string,
  );
  await writeAudit(supabase, mine.madrasaId, mine.userId, "salary_voided", {
    person_name: person?.name ?? "",
    salary_month: row.salary_month as string,
  });

  revalidatePath("/departments/salaries");
  revalidatePath("/departments/salaries/advances");
  revalidatePath(`/departments/salaries/${id}`);
  revalidatePath("/departments/expenses");
  revalidatePath("/departments/monthly");
  revalidatePath("/");
  return { ok: true };
}

/** مرحلہ 80 — پیشگی دیں؛ ساتھ ہی اخراجات میں واؤچر (قسم "تنخواہ"، عنوان میں پیشگی) */
export async function addSalaryAdvance(
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const personType = clean(formData.get("person_type"), 20);
  const personId = clean(formData.get("person_id"), 40);
  const amount = parseNumber(clean(formData.get("amount"), 20));
  const advanceDate = clean(formData.get("advance_date"), 10);
  const paymentMethod = clean(formData.get("payment_method"), 20);
  const note = clean(formData.get("note"), 500);

  if (!SALARY_PERSON_TYPES.includes(personType as SalaryPersonType))
    return { error: t(lang, "sal.err.person_invalid") };
  if (!personId) return { error: t(lang, "sal.err.person_required") };
  if (!Number.isInteger(amount) || amount < 1 || amount > 10000000)
    return { error: t(lang, "exp.err.amount_invalid") };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(advanceDate))
    return { error: t(lang, "exp.err.date_invalid") };
  if (advanceDate > todayInKarachi())
    return { error: t(lang, "exp.err.date_future") };
  if (!PAYMENT_METHODS.includes(paymentMethod as PaymentMethod))
    return { error: t(lang, "exp.err.method_invalid") };

  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isMadrasaOwner(supabase)))
    return { error: t(lang, "advance.err.only_admin") };

  const person = await getPerson(
    supabase,
    mine.madrasaId,
    personType as SalaryPersonType,
    personId,
  );
  if (!person) return { error: t(lang, "sal.err.person_not_found") };
  if (await isMonthClosed(supabase, mine.madrasaId, monthOfDate(advanceDate)))
    return { error: t(lang, "common.closed_month") };

  // میز موجود ہے؟ نہ ہو تو واؤچر بنانے سے پہلے صاف پیغام
  const { error: probeError } = await supabase
    .from("salary_advances")
    .select("id")
    .limit(1);
  if (probeError) {
    const code = (probeError as { code?: string }).code;
    if (code === "42P01" || code === "PGRST204" || code === "PGRST205")
      return { error: t(lang, "advance.err.sql_first") };
  }

  const { count } = await supabase
    .from("expenses")
    .select("id", { count: "exact", head: true })
    .eq("madrasa_id", mine.madrasaId);
  const voucherNumber = `V-${String((count ?? 0) + 1).padStart(4, "0")}`;
  const { data: expense, error: expenseError } = await supabase
    .from("expenses")
    .insert({
      madrasa_id: mine.madrasaId,
      voucher_number: voucherNumber,
      title: `تنخواہ پیشگی — ${person.name}`,
      category: "salary",
      section: person.section ?? "banat",
      amount,
      expense_date: advanceDate,
      payment_method: paymentMethod,
      note: note || null,
      status: "active",
      created_by: mine.userId,
    })
    .select("id")
    .single();
  if (expenseError || !expense) {
    if ((expenseError as { code?: string } | null)?.code === "23505")
      return { error: t(lang, "exp.err.voucher_clash") };
    return { error: t(lang, "funds.err.save_failed") };
  }
  const expenseId = expense.id as string;

  const { data, error } = await supabase
    .from("salary_advances")
    .insert({
      madrasa_id: mine.madrasaId,
      person_type: personType,
      person_id: personId,
      amount,
      advance_date: advanceDate,
      payment_method: paymentMethod,
      note: note || null,
      expense_id: expenseId,
      status: "active",
      created_by: mine.userId,
    })
    .select("id")
    .single();
  if (error || !data) {
    await supabase
      .from("expenses")
      .update({ status: "voided", updated_at: new Date().toISOString() })
      .eq("id", expenseId)
      .eq("madrasa_id", mine.madrasaId)
      .eq("status", "active");
    const code = (error as { code?: string } | null)?.code;
    if (code === "42P01" || code === "PGRST204" || code === "PGRST205")
      return { error: t(lang, "advance.err.sql_first") };
    return { error: t(lang, "funds.err.save_failed") };
  }

  await writeAudit(supabase, mine.madrasaId, mine.userId, "salary_advance_created", {
    person_type: personType,
    person_name: person.name,
    voucher_number: voucherNumber,
  });
  revalidatePath("/departments/salaries");
  revalidatePath("/departments/salaries/advances");
  revalidatePath("/departments/expenses");
  revalidatePath("/departments/monthly");
  revalidatePath("/");
  return { ok: true, id: data.id as string };
}

/** مرحلہ 80 — پیشگی منسوخ کریں؛ جڑا واؤچر بھی منسوخ۔ کٹوتی ہو چکی ہو تو پہلے وہ تنخواہ منسوخ کریں */
export async function voidSalaryAdvance(
  id: string,
  lang: Lang,
): Promise<ActionResult> {
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isMadrasaOwner(supabase)))
    return { error: t(lang, "advance.err.only_admin") };

  const { data: row } = await supabase
    .from("salary_advances")
    .select("advance_date, expense_id, deducted_amount, person_type, person_id")
    .eq("id", id)
    .eq("madrasa_id", mine.madrasaId)
    .eq("status", "active")
    .maybeSingle();
  if (!row) return { error: t(lang, "advance.err.not_found") };
  if ((row.deducted_amount as number) > 0)
    return { error: t(lang, "advance.err.void_deducted") };
  if (
    await isMonthClosed(
      supabase,
      mine.madrasaId,
      monthOfDate(row.advance_date as string),
    )
  )
    return { error: t(lang, "common.closed_month") };

  const { data, error } = await supabase
    .from("salary_advances")
    .update({ status: "voided", updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("madrasa_id", mine.madrasaId)
    .eq("status", "active")
    .select("id")
    .single();
  if (error || !data) return { error: t(lang, "sal.err.void_failed") };

  if (row.expense_id) {
    await supabase
      .from("expenses")
      .update({ status: "voided", updated_at: new Date().toISOString() })
      .eq("id", row.expense_id as string)
      .eq("madrasa_id", mine.madrasaId)
      .eq("status", "active");
  }
  const person = await getPerson(
    supabase,
    mine.madrasaId,
    row.person_type as SalaryPersonType,
    row.person_id as string,
  );
  await writeAudit(supabase, mine.madrasaId, mine.userId, "salary_advance_voided", {
    person_name: person?.name ?? "",
  });
  revalidatePath("/departments/salaries");
  revalidatePath("/departments/salaries/advances");
  revalidatePath("/departments/expenses");
  revalidatePath("/departments/monthly");
  revalidatePath("/");
  return { ok: true };
}
