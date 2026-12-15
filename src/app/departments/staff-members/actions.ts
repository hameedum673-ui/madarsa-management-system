/**
 * حصہ 3 — عملے کا انتظام (صرف مدرسے کا مالک)
 * مالک اپنے مدرسے میں عملہ شامل کرتا ہے — نیا مدرسہ نہیں بنتا؛
 * عملہ مالک کے مدرسے سے جڑتا ہے اور صرف وہی شعبے دیکھتا ہے جو مالک کھولے۔
 * ہر کام سرور پر جانچا جاتا ہے؛ RLS پالیسیاں بھی ہر لکھنے پر لاگو ہوتی ہیں۔
 * نوٹ (مرحلہ 069): جس Gmail کا پہلے سے اپنا مدرسہ ہے، وہ بھی عملہ بن سکتا
 * ہے — اگر وہ صرف زیرِ منظوری ہے (مدرسہ ہی نہیں) یا اس کا مدرسہ خالی ہے
 * (نہ طالب علم، نہ استاد، نہ داخلہ، نہ عملہ) تو اسے اس مدرسے کا عملہ بنا
 * دیا جاتا ہے۔ ڈیٹا والے مدرسے کا مالک منتقل نہیں ہوتا۔
 * نوٹ (مرحلہ 070): اپنا Gmail عملہ نہیں بن سکتا ('self')، اور خالی کی
 * جانچ میں پیسے کے ریکارڈ، جماعتیں، امتحانات، اطلاعات اور دستاویزات بھی
 * گنے جاتے ہیں۔
 */
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  ASSIGNABLE_ROLES,
  isMadrasaOwner,
  type ApprovalStatus,
} from "@/lib/approval";
import { getMyMadrasa } from "@/lib/students";
import type { MadrasaRole } from "@/lib/tenancy";
import {
  PERMISSION_MODULE_IDS,
  upsertPermissionRows,
} from "@/lib/permissions";
import { SECTION_IDS } from "@/lib/students";
import { isLang, t, type Lang } from "@/i18n/dictionary";
import { normalizeDigits } from "@/lib/parseNumber";

type ActionResult = { ok: true } | { error: string };

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** مرحلہ 127 — فارم کے چھپے ہوئے خانے سے زبان (نہ ملی تو اردو) */
function formLang(formData: FormData): Lang {
  const v =
    typeof formData.get("lang") === "string" ? formData.get("lang") : null;
  return isLang(v) && v !== "en" ? v : "ur";
}

function clean(value: FormDataEntryValue | null, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/** آڈٹ لاگ میں اندراج — ناکام ہو تو اصل کام نہیں رکتا */
async function writeAudit(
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

/** مالک کی جانچ — صرف super_admin (مدرسے کا مالک) یہ کام کر سکتا ہے */
type OwnerContext =
  | { error: string }
  | {
      supabase: ServerClient;
      madrasaId: string;
      userId: string;
    };

async function requireOwner(lang: Lang = "ur"): Promise<OwnerContext> {
  const supabase = await createClient();
  // حصہ 4 کی درستگی — مالک کی جانچ (سپر ایڈمن ہونا ضروری نہیں)
  const owner = await isMadrasaOwner(supabase);
  if (!owner) return { error: t(lang, "staffm.err.owner_only") };
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "staffm.err.owner_madrasa_missing") };
  return { supabase, ...mine };
}

/** ہدف میرے مدرسے کا عملہ ہو — ورنہ null */
async function getOwnStaffByEmail(
  supabase: ServerClient,
  email: string,
  madrasaId: string,
) {
  const { data } = await supabase
    .from("approved_users")
    .select("id, email, name, status")
    .eq("email", email)
    .eq("member_type", "staff")
    .eq("assigned_madrasa_id", madrasaId)
    .single();
  return (data as { id: string; email: string; name: string; status: string } | null) ?? null;
}

async function getOwnStaffById(
  supabase: ServerClient,
  id: string,
  madrasaId: string,
) {
  const { data } = await supabase
    .from("approved_users")
    .select("id, email, name, status")
    .eq("id", id)
    .eq("member_type", "staff")
    .eq("assigned_madrasa_id", madrasaId)
    .single();
  return (data as { id: string; email: string; name: string; status: string } | null) ?? null;
}

/**
 * عملے کی اجازتیں محفوظ کریں — ہر ماڈیول + ہر شعبے کی واضح قطار
 * (کوئی قطار نہ ہو تو اجازت سمجھی جاتی ہے، اس لیے سب کچھ واضح لکھنا ضروری ہے)
 * ترتیبات ہمیشہ کھلی (ذاتی کھاتہ)؛ بیک اپ اور عمومی ریکارڈ ہمیشہ بند (صرف مالک)۔
 */
async function saveStaffPermissionRows(
  supabase: ServerClient,
  email: string,
  userId: string,
  formData: FormData,
  lang: Lang = "ur",
): Promise<string | null> {
  const rows = PERMISSION_MODULE_IDS.map((module) => ({
    user_email: email,
    module,
    allowed:
      module === "settings"
        ? true
        : module === "backup" || module === "general"
          ? false
          : formData.get(`mod_${module}`) === "on",
    updated_by: userId,
    updated_at: new Date().toISOString(),
  }));

  // SQL 081 نہ چلی ہو تو att-staff کے بغیر دوبارہ — باقی اجازتیں بچ جائیں
  const error = await upsertPermissionRows(supabase, rows);
  if (error) {
    if (error.code === "23514")
      return t(lang, "staffm.err.perms_sql");
    return t(lang, "staffm.err.perms_failed");
  }

  const sectionRows = SECTION_IDS.map((section) => ({
    user_email: email,
    section,
    allowed: formData.get(`sec_${section}`) === "on",
    updated_by: userId,
    updated_at: new Date().toISOString(),
  }));

  const { error: sectionError } = await supabase
    .from("user_sections")
    .upsert(sectionRows, { onConflict: "user_email,section" });
  if (sectionError) {
    if ((sectionError as { code?: string } | null)?.code === "42P01")
      return t(lang, "staffm.err.sections_sql");
    return t(lang, "staffm.err.sections_failed");
  }

  return null;
}

/** نیا عملہ شامل کریں — نیا مدرسہ نہیں بنتا، عملہ میرے مدرسے سے جڑتا ہے */
export async function addStaffMember(
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const email = clean(formData.get("email"), 200).toLowerCase();
  const name = clean(formData.get("name"), 100);
  const whatsapp = normalizeDigits(clean(formData.get("whatsapp"), 20));
  const designation = clean(formData.get("designation"), 100);
  const role = clean(formData.get("role"), 30);
  if (!validEmail(email)) return { error: t(lang, "staffm.err.email_invalid") };
  if (!name) return { error: t(lang, "staffm.err.name_required") };
  if (!designation) return { error: t(lang, "staffm.err.designation_required") };
  if (!(ASSIGNABLE_ROLES as string[]).includes(role))
    return { error: t(lang, "staffm.err.role_invalid") };

  const checked = await requireOwner(lang);
  if ("error" in checked) return { error: checked.error };
  const { supabase, madrasaId, userId } = checked;

  // مرحلہ 069 — پہلے محفوظ منتقلی آزمائیں (زیرِ منظوری قطار اپنانا، یا
  // خالی ٹرائل مدرسے کے مالک کو عملہ بنانا)۔ فنکشن نہ ہو (SQL نہ چلی ہو)
  // تو پرانا راستہ چلتا ہے — نیا Gmail پھر بھی شامل ہو جاتا ہے۔
  let staffId: string | null = null;
  let transferredFrom: string | null = null;
  const { data: existingBefore } = await supabase
    .from("approved_users")
    .select("assigned_madrasa_id")
    .eq("email", email)
    .single();
  const oldMadrasaId =
    (existingBefore as { assigned_madrasa_id?: string | null } | null)
      ?.assigned_madrasa_id ?? null;

  const { data: moved, error: rpcError } = await supabase.rpc(
    "transfer_gmail_to_staff",
    {
      p_email: email,
      p_madrasa_id: madrasaId,
      p_designation: designation,
      p_role: role,
      p_name: name,
      p_whatsapp: whatsapp || "",
      p_approved_by: userId,
    },
  );
  if (!rpcError && moved) {
    const m = moved as { result_status?: string; staff_id?: string | null };
    if (m.result_status === "ok" && m.staff_id) {
      staffId = m.staff_id;
      if (oldMadrasaId && oldMadrasaId !== madrasaId)
        transferredFrom = oldMadrasaId;
    } else if (m.result_status === "self") {
      return { error: t(lang, "staffm.err.self_add") };
    } else if (m.result_status === "has_data") {
      return { error: t(lang, "staffm.err.own_madrasa_data") };
    } else if (m.result_status === "other_staff") {
      return { error: t(lang, "staffm.err.other_staff") };
    } else if (m.result_status === "already_here") {
      return { error: t(lang, "staffm.err.email_exists") };
    } else if (m.result_status === "not_owner") {
      return { error: t(lang, "staffm.err.owner_only") };
    }
    // 'not_found' → نیچے نیا ریکارڈ بنتا ہے
  }

  if (!staffId) {
    // پرانا راستہ — یا تو فنکشن نہیں چلی، یا Gmail بالکل نیا ہے
    const { data: existing } = await supabase
      .from("approved_users")
      .select("id, status")
      .eq("email", email)
      .single();
    if (existing) {
      return {
        error: t(lang, "staffm.err.own_madrasa"),
      };
    }

    const { data, error } = await supabase
      .from("approved_users")
      .insert({
        email,
        name,
        whatsapp: whatsapp || null,
        status: "approved",
        assigned_role: role as MadrasaRole,
        assigned_madrasa_id: madrasaId,
        member_type: "staff",
        designation,
        approved_by: userId,
      })
      .select("id")
      .single();
    if (error || !data) {
      if ((error as { code?: string } | null)?.code === "23505")
        return { error: t(lang, "staffm.err.email_exists") };
      return { error: t(lang, "staffm.err.add_failed") };
    }
    staffId = (data as { id: string }).id;
  }

  // اجازتیں — ہر ماڈیول کی واضح قطار
  const permError = await saveStaffPermissionRows(
    supabase,
    email,
    userId,
    formData,
    lang,
  );
  if (permError) {
    // محفوظ رخ: اجازتیں نہ بنیں تو عملہ لاگ ان ہی نہ کر سکے
    // (ورنہ کوئی قطار نہ ہونے پر سب کچھ کھلا سمجھا جاتا)
    await supabase
      .from("approved_users")
      .update({ status: "disabled", updated_at: new Date().toISOString() })
      .eq("id", staffId);
    return { error: permError };
  }

  await writeAudit(supabase, madrasaId, userId, "staff_added", {
    approved_user_id: staffId,
    email,
    designation,
    role,
    ...(transferredFrom ? { transferred_from: transferredFrom } : {}),
  });

  revalidatePath("/departments/staff-members");
  revalidatePath("/departments/users-permissions");
  return { ok: true };
}

/** عملے کی رسائی بند / بحال کریں — ریکارڈ کبھی حذف نہیں ہوتا */
export async function setStaffStatus(
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const id = clean(formData.get("id"), 100);
  const status = clean(formData.get("status"), 20);
  if (!id) return { error: t(lang, "staffm.err.not_found") };
  if (status !== "approved" && status !== "disabled")
    return { error: t(lang, "staffm.err.status_invalid") };

  const checked = await requireOwner(lang);
  if ("error" in checked) return { error: checked.error };
  const { supabase, madrasaId, userId } = checked;

  const target = await getOwnStaffById(supabase, id, madrasaId);
  if (!target) return { error: t(lang, "staffm.err.not_found") };

  const { error } = await supabase
    .from("approved_users")
    .update({
      status: status as ApprovalStatus,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: t(lang, "staffm.err.status_failed") };

  await writeAudit(
    supabase,
    madrasaId,
    userId,
    status === "approved" ? "staff_reactivated" : "staff_disabled",
    {
      approved_user_id: target.id,
      email: target.email,
    },
  );

  revalidatePath("/departments/staff-members");
  revalidatePath("/departments/users-permissions");
  return { ok: true };
}

/** موجودہ عملے کی اجازتیں بدلیں — صرف میرے مدرسے کے عملے کی */
export async function setStaffPermissions(
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const email = clean(formData.get("user_email"), 200).toLowerCase();
  if (!validEmail(email)) return { error: t(lang, "staffm.err.email_bad") };

  const checked = await requireOwner(lang);
  if ("error" in checked) return { error: checked.error };
  const { supabase, madrasaId, userId } = checked;

  const target = await getOwnStaffByEmail(supabase, email, madrasaId);
  if (!target) return { error: t(lang, "staffm.err.not_found") };

  const permError = await saveStaffPermissionRows(
    supabase,
    email,
    userId,
    formData,
    lang,
  );
  if (permError) return { error: permError };

  await writeAudit(supabase, madrasaId, userId, "permissions_updated", {
    user_email: email,
  });

  revalidatePath("/departments/staff-members");
  revalidatePath("/");
  return { ok: true };
}
