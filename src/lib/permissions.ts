/**
 * مرحلہ 26 — اختیارات اور اجازتیں
 * اجازت ای میل سے جڑی ہے (ہر صارف کی Gmail مستقل پہچان ہے)۔
 * پہلے سے سب کچھ اجازت شدہ ہے — صرف وہی شعبہ بند ہوتا ہے جسے ایڈمن واضح
 * طور پر بند کرے۔ "صارفین اور اکاؤنٹس"، "اختیارات اور اجازتیں" اور
 * "تنخواہیں" اس فہرست میں نہیں ہیں — وہ صرف ایڈمن کے لیے ہیں۔
 */
import { cache } from "react";
import { GROUPS } from "@/data/departments";
import { SECTION_IDS, type SectionId } from "@/lib/students";
import { isAppAdmin, isMadrasaOwner } from "@/lib/approval";
import { getMyProfile } from "@/lib/myProfile";
import type { createClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** وہ شعبے جن کی اجازت ایڈمن مقرر کر سکتا ہے (عشر، لائبریری اور اب عملے کی حاضری بھی) */
export const PERMISSION_MODULE_IDS: string[] = GROUPS.flatMap((g) =>
  g.modules
    .filter(
      (m) =>
        m.id !== "users" && m.id !== "permissions" && m.id !== "salaries",
    )
    .map((m) => m.id),
);

export interface UserPermissionRow {
  user_email: string;
  module: string;
  allowed: boolean;
}

/** مرحلہ 53 — صارف کے شعبے کی اجازت (بنین / بنات) */
export interface UserSectionRow {
  user_email: string;
  section: string;
  allowed: boolean;
}

/**
 * مرحلہ 54 — موجودہ صارف کو کون سے شعبے (بنین / بنات) دیکھنے کی اجازت ہے۔
 * ایڈمن → دونوں؛ ورنہ user_sections کی بند والی قطاریں ہٹا دی جاتی ہیں۔
 * جانچ ناکام ہو تو کوئی شعبہ نہیں (fail-closed) — البتہ مالک/ایڈمن
 * کو دونوں ملتے ہیں تاکہ وہ خود تالے میں نہ پھنسے۔
 */
const getMyAllowedSectionsCached = cache(
  async (supabase: ServerClient): Promise<Set<SectionId>> => {
    const all = new Set<SectionId>(SECTION_IDS);
    try {
      // کردار + ای میل ایک ہی شناخت والے سوال سے (getMyProfile) —
      // isAppAdmin اور auth والا الگ چکر نہیں لگتا۔ اصول وہی ہے:
      // super_admin یا ای میل نہ ہو تو دونوں شعبے۔
      const profile = await getMyProfile();
      if (profile?.role === "super_admin") return all;
      let email = profile?.email ?? null;
      if (!profile) {
        // شناخت والا سوال ناکام ہو تو پرانا رستہ — ای میل auth سے،
        // تاکہ بند شعبہ غلطی کی حالت میں بھی کھل نہ جائے۔
        const {
          data: { user },
        } = await supabase.auth.getUser();
        email = user?.email ?? null;
      }
      if (!email) return all;
      const { data, error } = await supabase
        .from("user_sections")
        .select("section, allowed")
        .eq("user_email", email.toLowerCase());
      if (error) {
        // جانچ ناکام — مالک کو دونوں، باقی کو کوئی شعبہ نہیں
        return (await isMadrasaOwner(supabase))
          ? all
          : new Set<SectionId>();
      }
      const rows = (data ?? []) as { section: string; allowed: boolean }[];
      for (const r of rows) {
        if (!r.allowed) all.delete(r.section as SectionId);
      }
      return all;
    } catch {
      try {
        if ((await isAppAdmin(supabase)) || (await isMadrasaOwner(supabase)))
          return all;
      } catch {
        /* نیچے بند ہی رہے گا */
      }
      return new Set<SectionId>();
    }
  },
);

export async function getMyAllowedSections(
  supabase: ServerClient,
): Promise<Set<SectionId>> {
  // نقل واپس کریں — کوئی صفحہ اس میں تبدیلی کرے تو یادداشت والی
  // اصل فہرست خراب نہ ہو۔
  return new Set(await getMyAllowedSectionsCached(supabase));
}

/**
 * مرحلہ 55 — رپورٹس میں چنا ہوا شعبہ (بنین / بنات / سب)۔
 * بند شعبہ چنا ہو تو "سب" لوٹاتا ہے (یعنی اجازت والے شعبے)۔
 */
export function getMySectionFilter(
  allowedSections: Set<SectionId>,
  rawSection: string | undefined,
): SectionId | "all" {
  const raw = rawSection ?? "all";
  if (
    (SECTION_IDS as string[]).includes(raw) &&
    allowedSections.has(raw as SectionId)
  )
    return raw as SectionId;
  return "all";
}

/**
 * مرحلہ 60 — سرور ایکشن کے شروع میں شعبے کی اجازت کی جانچ۔
 * ایڈمن → ہمیشہ اجازت؛ ورنہ my_module_allowed() کی RPC — بند شعبہ
 * ہو تو false۔ جانچ ناکام ہو تو اجازت نہیں (fail-closed) — البتہ
 * مالک/ایڈمن کو اجازت رہتی ہے۔ عام حالت میں کوئی فرق نہیں۔
 */
export const MODULE_DENIED_ERROR =
  "اس شعبے میں کام کرنے کی اجازت نہیں ہے۔";

/**
 * عملے کی حاضری (att-staff) کی مؤثر اجازت قطاروں سے:
 * اپنی قطار ہو تو وہی؛ نہ ہو (SQL 081 سے پہلے / پرانا عملہ) تو
 * اساتذہ کی حاضری والی اجازت — تاکہ موجودہ عملے کی رسائی اچانک
 * نہ بڑھے نہ گھٹے۔ کوئی قطار نہ ہو تو اجازت (پرانا اصول)۔
 */
export function attStaffAllowedFromRows(
  rows: { module: string; allowed: boolean }[],
): boolean {
  const own = rows.find((r) => r.module === "att-staff");
  if (own) return own.allowed !== false;
  const teachers = rows.find((r) => r.module === "att-teachers");
  if (teachers) return teachers.allowed !== false;
  return true;
}

/**
 * اجازتوں کی قطاریں محفوظ کریں۔ SQL 081 نہ چلی ہو تو DB کی جانچ
 * att-staff کو رد کرتی ہے (23514) اور ساری اجازتیں رک جاتی تھیں —
 * اس صورت میں att-staff کے بغیر دوبارہ محفوظ کریں؛ باقی سب بچ جائے،
 * اور att-staff کی اجازت اس وقت تک att-teachers سے چلے گی۔
 */
export async function upsertPermissionRows(
  supabase: ServerClient,
  rows: {
    user_email: string;
    module: string;
    allowed: boolean;
    updated_by: string;
    updated_at: string;
  }[],
): Promise<{ code?: string } | null> {
  const { error } = await supabase
    .from("user_permissions")
    .upsert(rows, { onConflict: "user_email,module" });
  if (!error) return null;
  if ((error as { code?: string }).code === "23514") {
    const retry = await supabase
      .from("user_permissions")
      .upsert(
        rows.filter((r) => r.module !== "att-staff"),
        { onConflict: "user_email,module" },
      );
    if (!retry.error) return null;
    return retry.error as { code?: string };
  }
  return error as { code?: string };
}

export async function isModuleAllowedForMe(
  supabase: ServerClient,
  moduleId: string,
): Promise<boolean> {
  try {
    if (await isAppAdmin(supabase)) return true;
    if (moduleId === "att-staff") {
      // اپنی قطار نہ ہو تو att-teachers والی اجازت (SQL 081 سے پہلے بھی)
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("user_permissions")
        .select("module, allowed")
        .eq("user_email", (user?.email ?? "").toLowerCase())
        .in("module", ["att-staff", "att-teachers"]);
      if (!error && data)
        return attStaffAllowedFromRows(
          data as { module: string; allowed: boolean }[],
        );
    }
    const { data, error } = await supabase.rpc("my_module_allowed", {
      p_module: moduleId,
    });
    if (error) return await isMadrasaOwner(supabase);
    return data !== false;
  } catch {
    try {
      return (
        (await isAppAdmin(supabase)) || (await isMadrasaOwner(supabase))
      );
    } catch {
      return false;
    }
  }
}
