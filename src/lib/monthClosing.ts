/**
 * مرحلہ 39 — مہینے کی بندش کے مشترکہ مددگار
 * بند مہینے میں مالیاتی اندراج (نیا یا منسوخ) نہیں ہو سکتا۔
 * جانچ ناکام ہو تو بند مانا جاتا ہے (fail-closed) — غلطی کی حالت
 * میں بند مہینے کا حساب بدلنے سے بہتر ہے کام رک جائے اور دوبارہ
 * کوشش ہو۔ عام حالت میں کوئی فرق نہیں۔
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SectionId } from "@/lib/students";
import { fetchAllRows } from "@/lib/fetchAll";
import { sectionParam } from "@/lib/reportTotals";

/** بند مہینے پر دکھائی جانے والی اردو غلطی */
export const CLOSED_MONTH_ERROR =
  "یہ مہینہ بند ہے — پہلے مہینہ دوبارہ کھولیں۔";

/** تاریخ "YYYY-MM-DD" سے مہینہ "YYYY-MM" */
export function monthOfDate(date: string): string {
  return date.slice(0, 7);
}

type Client = SupabaseClient;

/** کیا یہ مہینہ بند ہے؟ (جانچ میں غلطی ہو تو بند مانا جاتا ہے) */
export async function isMonthClosed(
  supabase: Client,
  madrasaId: string,
  month: string,
): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("month_closings")
      .select("is_closed")
      .eq("madrasa_id", madrasaId)
      .eq("month", month)
      .maybeSingle();
    if (error) return true;
    return (data as { is_closed: boolean } | null)?.is_closed === true;
  } catch {
    return true;
  }
}

/** مہینہ بند کریں یا دوبارہ کھولیں (ایک قطار فی مہینہ) */
export async function upsertClosing(
  supabase: Client,
  madrasaId: string,
  month: string,
  closed: boolean,
  userId: string,
): Promise<{ ok: true } | { error: string }> {
  const { error } = await supabase.from("month_closings").upsert(
    {
      madrasa_id: madrasaId,
      month,
      is_closed: closed,
      closed_by: userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "madrasa_id,month" },
  );
  if (error) {
    return { error: "محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔" };
  }
  return { ok: true };
}

/**
 * اس مہینے سے پہلے کا بقیہ = پہلے کی فعال فیس + عطیات
 * + زکوٰۃ (وصولی) + عشر (وصولی) − پہلے کے فعال اخراجات
 * (مرحلہ 48 — وکالت کا اصول: زکوٰۃ اور عشر آمدنی میں شامل ہیں؛
 * مرحلہ 49 — تقسیم ختم، صرف وصولی گنی جاتی ہے)
 */
export async function getBalanceBefore(
  supabase: Client,
  month: string,
  // مرحلہ 54 — دی جائے تو فیس صرف انہی شعبوں کی گنی جاتی ہے
  allowedSections?: Set<SectionId>,
): Promise<number> {
  // رفتار (SQL 085): ابتدائی بقیہ ایک سوال میں — RPC نہ چلے (SQL
  // ابھی نہیں چلی) تو نیچے پرانا رستہ ساری پرانی قطاریں منگوائے گا۔
  // شعبے نہ دیے گئے ہوں تو پرانا رستہ ہی چلے گا (اصول ویسا ہی رہے)۔
  if (allowedSections) {
    try {
      const { data, error } = await supabase.rpc("get_balance_before", {
        p_month: month,
        p_section: sectionParam(allowedSections),
      });
      if (!error) {
        const n =
          typeof data === "number"
            ? data
            : typeof data === "string" && data.trim() !== ""
              ? Number(data)
              : NaN;
        if (Number.isFinite(n)) return n;
      }
    } catch {
      /* پرانا رستہ نیچے ہے */
    }
  }
  try {
    // رفتار درستی 13-12-2026: پانچوں سوال ایک ساتھ
    const [
      { data: feesData },
      { data: donationsData },
      { data: expensesData },
      { data: zakatData },
      { data: ushrData },
    ] = await Promise.all([
      // 1000 قطاروں کی حد سے بچنے کے لیے حصوں میں لیں (fetchAllRows)
      fetchAllRows(() =>
        supabase
          .from("fee_payments")
          .select("amount, students(section)")
          .lt("fee_month", month)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("donations")
          .select("amount, section")
          .lt("donation_date", `${month}-01`)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("expenses")
          .select("amount, section")
          .lt("expense_date", `${month}-01`)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("zakat_records")
          .select("kind, amount, section")
          .lt("record_date", `${month}-01`)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("ushr_records")
          .select("kind, amount, section")
          .lt("record_date", `${month}-01`)
          .eq("status", "active"),
      ),
    ]);
    const fees = (
      (feesData ?? []) as unknown as {
        amount: number;
        students: { section: string } | null;
      }[]
    )
      .filter(
        (f) =>
          !allowedSections ||
          allowedSections.has((f.students?.section ?? "banat") as SectionId),
      )
      .reduce((sum, f) => sum + (f.amount ?? 0), 0);
    // مرحلہ 62 — دی جائے تو عطیات بھی صرف انہی شعبوں کے
    const donations = (
      (donationsData ?? []) as { amount: number; section: string | null }[]
    )
      .filter(
        (d) =>
          !allowedSections ||
          allowedSections.has((d.section ?? "banat") as SectionId),
      )
      .reduce((sum, d) => sum + (d.amount ?? 0), 0);
    // مرحلہ 62 — دی جائے تو اخراجات بھی صرف انہی شعبوں کے
    const expenses = (
      (expensesData ?? []) as { amount: number; section: string | null }[]
    )
      .filter(
        (e) =>
          !allowedSections ||
          allowedSections.has((e.section ?? "banat") as SectionId),
      )
      .reduce((sum, e) => sum + (e.amount ?? 0), 0);
    // مرحلہ 49 — تقسیم ختم: صرف "وصولی" گنی جاتی ہے
    const netOf = (rows: { kind: string; amount: number }[] | null) =>
      (rows ?? [])
        .filter((r) => r.kind === "received")
        .reduce((sum, r) => sum + (r.amount ?? 0), 0);
    // مرحلہ 62 — دی جائے تو زکوٰۃ بھی صرف انہی شعبوں کی
    const zakatNet = netOf(
      ((zakatData ?? []) as {
        kind: string;
        amount: number;
        section: string | null;
      }[]).filter(
        (r) =>
          !allowedSections ||
          allowedSections.has((r.section ?? "banat") as SectionId),
      ),
    );
    // مرحلہ 62 — دی جائے تو عشر بھی صرف انہی شعبوں کا
    const ushrNet = netOf(
      ((ushrData ?? []) as {
        kind: string;
        amount: number;
        section: string | null;
      }[]).filter(
        (r) =>
          !allowedSections ||
          allowedSections.has((r.section ?? "banat") as SectionId),
      ),
    );
    return fees + donations + zakatNet + ushrNet - expenses;
  } catch {
    return 0;
  }
}
