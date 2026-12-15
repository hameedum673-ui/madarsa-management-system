/**
 * مرحلہ 5 — اساتذہ کے Server Actions (اضافہ / تبدیلی)
 * ہر کام سرور پر جانچا جاتا ہے؛ RLS پالیسیاں بھی ہر لکھنے پر لاگو ہوتی ہیں۔
 * ریکارڈ کبھی حذف نہیں ہوتا — خارج صرف status سے ہوتا ہے۔
 * نوٹ: تنخواہ اس ماڈیول میں نہیں ہے۔
 */
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getMyAllowedSections,
  isModuleAllowedForMe,
} from "@/lib/permissions";
import { isAppAdmin, isMadrasaOwner } from "@/lib/approval";
import {
  DEPARTMENT_IDS,
  SECTION_IDS,
  getMyMadrasa,
  type DepartmentId,
  type SectionId,
  type StudentStatus,
} from "@/lib/students";
import { isLang, t, type Lang } from "@/i18n/dictionary";
import { removeTeacherPhoto, uploadTeacherPhoto } from "@/lib/photos";
import { normalizeDigits } from "@/lib/parseNumber";

/** مرحلہ 104 — فارم کے چھپے ہوئے خانے سے زبان (نہ ملی تو اردو) */
function formLang(formData: FormData): Lang {
  const v = typeof formData.get("lang") === "string" ? formData.get("lang") : null;
  return isLang(v) && v !== "en" ? v : "ur";
}

type ActionResult = { ok: true } | { error: string };

function clean(value: FormDataEntryValue | null, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validDate(value: string): boolean {
  if (!value) return false;
  const d = new Date(value);
  return !Number.isNaN(d.getTime());
}

function notFuture(value: string): boolean {
  const d = new Date(value);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d <= today;
}

function validPhone(value: string): boolean {
  return value === "" || /^[0-9+\-()\s]{7,20}$/.test(value);
}

function validCnic(value: string): boolean {
  return value === "" || /^[0-9-]{13,15}$/.test(value);
}

interface TeacherFields {
  name: string;
  fatherName: string;
  phone: string;
  cnic: string;
  qualification: string;
  department: DepartmentId;
  section: SectionId;
  position: string;
  joiningDate: string;
  address: string;
}

/** فارم کی جانچ — غلط ہو تو زبان کے حساب سے غلطی، درست ہو تو صاف شدہ کھیت */
function validateFields(
  formData: FormData,
  lang: Lang,
): { fields: TeacherFields } | { error: string } {
  const name = clean(formData.get("name"), 100);
  const fatherName = clean(formData.get("father_name"), 100);
  const phone = normalizeDigits(clean(formData.get("phone"), 20));
  const cnic = normalizeDigits(clean(formData.get("cnic"), 15));
  const qualification = clean(formData.get("qualification"), 200);
  const department = clean(formData.get("department"), 20);
  const section = clean(formData.get("section"), 20);
  const position = clean(formData.get("position"), 100);
  const joiningDate = clean(formData.get("joining_date"), 10);
  const address = clean(formData.get("address"), 500);

  if (!name) return { error: t(lang, "teacher.err.name_required") };
  if (!fatherName) return { error: t(lang, "student.err.father_required") };
  if (!DEPARTMENT_IDS.includes(department as DepartmentId))
    return { error: t(lang, "student.err.dept_invalid") };
  if (!SECTION_IDS.includes(section as SectionId))
    return { error: t(lang, "student.err.section_invalid") };
  if (!validDate(joiningDate))
    return { error: t(lang, "teacher.err.joining_invalid") };
  if (!notFuture(joiningDate))
    return { error: t(lang, "teacher.err.joining_future") };
  if (!validPhone(phone)) return { error: t(lang, "teacher.err.phone_invalid") };
  if (!validCnic(cnic))
    return { error: t(lang, "teacher.err.cnic_invalid") };

  return {
    fields: {
      name,
      fatherName,
      phone,
      cnic,
      qualification,
      department: department as DepartmentId,
      section: section as SectionId,
      position,
      joiningDate,
      address,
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

/** نیا استاد شامل کریں */
export async function addTeacher(formData: FormData): Promise<ActionResult> {
  const lang = formLang(formData);
  const checked = validateFields(formData, lang);
  if ("error" in checked) return { error: checked.error };
  const f = checked.fields;

  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "teachers"))) {
    return { error: t(lang, "common.not_allowed") };
  }

  // مرحلہ 54 — بند شعبے میں ریکارڈ درج نہیں ہو سکے گا
  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has(f.section))
    return { error: t(lang, "student.err.section_denied") };

  // تصویر: پہلے اپلوڈ کریں، پھر ریکارڈ بنائیں — اپلوڈ ناکام ہو تو کچھ نہیں بنتا
  let photoPath: string | null = null;
  const photo = formData.get("photo");
  if (photo instanceof File && photo.size > 0) {
    const uploaded = await uploadTeacherPhoto(supabase, mine.madrasaId, photo);
    if ("error" in uploaded) {
      return { error: t(lang, `teacher.photo.err_${uploaded.error}`) };
    }
    photoPath = uploaded.path;
  }

  const { data, error } = await supabase
    .from("teachers")
    .insert({
      madrasa_id: mine.madrasaId,
      name: f.name,
      father_name: f.fatherName,
      phone: f.phone || null,
      cnic: f.cnic || null,
      qualification: f.qualification || null,
      department: f.department,
      section: f.section,
      position: f.position || null,
      joining_date: f.joiningDate,
      address: f.address || null,
      photo_path: photoPath,
      status: "active",
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: t(lang, "student.err.save_failed") };
  }

  await writeAudit(supabase, mine.madrasaId, mine.userId, "teacher_created", {
    teacher_id: data.id as string,
    name: f.name,
  });

  revalidatePath("/departments/teachers");
  revalidatePath("/");
  return { ok: true };
}

/** استاد کا ریکارڈ تبدیل کریں — مدرسہ کبھی نہیں بدلتا */
export async function updateTeacher(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const checked = validateFields(formData, lang);
  if ("error" in checked) return { error: checked.error };
  const f = checked.fields;

  const status = clean(formData.get("status"), 20);
  if (status !== "active" && status !== "withdrawn")
    return { error: t(lang, "teacher.err.status_invalid") };

  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "teachers"))) {
    return { error: t(lang, "common.not_allowed") };
  }

  // مرحلہ 54 — بند شعبے میں ریکارڈ درج نہیں ہو سکے گا
  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has(f.section))
    return { error: t(lang, "student.err.section_denied") };

  // تصویر: ہٹانا ہو یا نئی لگانی ہو — پہلے پرانی کا راستہ لیں،
  // نئی اپلوڈ کریں، پھر ریکارڈ بدلیں؛ پرانی فائل بعد میں ہٹے گی۔
  const removePhoto = formData.get("remove_photo") === "1";
  const newPhoto = formData.get("photo");
  let oldPhotoPath: string | null = null;
  let nextPhotoPath: string | null | undefined;
  if (removePhoto || (newPhoto instanceof File && newPhoto.size > 0)) {
    const { data: current } = await supabase
      .from("teachers")
      .select("photo_path")
      .eq("id", id)
      .eq("madrasa_id", mine.madrasaId)
      .single();
    oldPhotoPath = (current?.photo_path as string | null) ?? null;
  }
  if (removePhoto) {
    nextPhotoPath = null;
  } else if (newPhoto instanceof File && newPhoto.size > 0) {
    const uploaded = await uploadTeacherPhoto(supabase, mine.madrasaId, newPhoto);
    if ("error" in uploaded) {
      return { error: t(lang, `teacher.photo.err_${uploaded.error}`) };
    }
    nextPhotoPath = uploaded.path;
  }

  // RLS خود یقین دلاتی ہے کہ یہ استاد اسی مدرسے کا ہے
  const { data, error } = await supabase
    .from("teachers")
    .update({
      name: f.name,
      father_name: f.fatherName,
      phone: f.phone || null,
      cnic: f.cnic || null,
      qualification: f.qualification || null,
      department: f.department,
      section: f.section,
      position: f.position || null,
      joining_date: f.joiningDate,
      address: f.address || null,
      status: status as StudentStatus,
      updated_at: new Date().toISOString(),
      ...(nextPhotoPath !== undefined ? { photo_path: nextPhotoPath } : {}),
    })
    .eq("id", id)
    .eq("madrasa_id", mine.madrasaId)
    .select("id")
    .single();

  if (error || !data) {
    return { error: t(lang, "student.err.update_failed") };
  }

  // تصویر بدل گئی ہو تو پرانی فائل ہٹا دیں (ناکام ہو تو رہ جائے گی)
  if (
    nextPhotoPath !== undefined &&
    oldPhotoPath &&
    oldPhotoPath !== nextPhotoPath
  ) {
    await removeTeacherPhoto(supabase, oldPhotoPath);
  }

  await writeAudit(supabase, mine.madrasaId, mine.userId, "teacher_updated", {
    teacher_id: data.id as string,
    name: f.name,
  });

  revalidatePath("/departments/teachers");
  revalidatePath(`/departments/teachers/${id}`);
  revalidatePath("/");
  return { ok: true };
}

/** استاد کو جماعت سونپنا — صرف منتظم/مالک (صفحہ بھی فارم صرف انہیں دکھاتا ہے) */
export async function assignTeacherClass(
  teacherId: string,
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  const admin = await isAppAdmin(supabase);
  const owner = await isMadrasaOwner(supabase);
  if (!admin && !owner) return { error: t(lang, "common.not_allowed") };
  if (!(await isModuleAllowedForMe(supabase, "teachers"))) {
    return { error: t(lang, "common.not_allowed") };
  }
  const classId = clean(formData.get("class_id"), 100);
  const subject = clean(formData.get("subject"), 100);
  if (!classId) return { error: t(lang, "teacher.classes.err.class") };
  // استاد اور جماعت — دونوں میرے مدرسے کے، ایک ہی شعبے اور حصے کے
  const { data: teacher } = await supabase
    .from("teachers")
    .select("id, department, section")
    .eq("id", teacherId)
    .eq("madrasa_id", mine.madrasaId)
    .single();
  if (!teacher) return { error: t(lang, "common.not_logged_in") };
  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has(teacher.section as SectionId)) {
    return { error: t(lang, "common.not_allowed") };
  }
  const { data: klass } = await supabase
    .from("classes")
    .select("id, name, department, section")
    .eq("id", classId)
    .eq("madrasa_id", mine.madrasaId)
    .eq("status", "active")
    .single();
  if (
    !klass ||
    klass.department !== teacher.department ||
    klass.section !== teacher.section
  ) {
    return { error: t(lang, "teacher.classes.err.class") };
  }
  // پہلے سے سونپی ہوئی تو نقل نہ بنے
  const { data: existing } = await supabase
    .from("teacher_classes")
    .select("id")
    .eq("madrasa_id", mine.madrasaId)
    .eq("teacher_id", teacherId)
    .eq("class_id", classId)
    .eq("subject", subject)
    .maybeSingle();
  if (existing) return { error: t(lang, "teacher.classes.err.duplicate") };
  const { error } = await supabase.from("teacher_classes").insert({
    madrasa_id: mine.madrasaId,
    teacher_id: teacherId,
    class_id: classId,
    subject,
  });
  if (error) return { error: t(lang, "student.err.save_failed") };
  await writeAudit(supabase, mine.madrasaId, mine.userId, "teacher_class_assigned", {
    teacher_id: teacherId,
    class_id: classId,
    subject,
  });
  revalidatePath(`/departments/teachers/${teacherId}`);
  revalidatePath(`/departments/classes/${classId}`);
  return { ok: true };
}

/** سونپی ہوئی جماعت ہٹانا — صرف جوڑ مٹتا ہے، استاد/جماعت نہیں */
export async function removeTeacherClass(
  teacherId: string,
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  const admin = await isAppAdmin(supabase);
  const owner = await isMadrasaOwner(supabase);
  if (!admin && !owner) return { error: t(lang, "common.not_allowed") };
  if (!(await isModuleAllowedForMe(supabase, "teachers"))) {
    return { error: t(lang, "common.not_allowed") };
  }
  const assignmentId = clean(formData.get("assignment_id"), 100);
  if (!assignmentId) return { error: t(lang, "common.not_logged_in") };
  const { data: row } = await supabase
    .from("teacher_classes")
    .select("id, class_id")
    .eq("id", assignmentId)
    .eq("madrasa_id", mine.madrasaId)
    .eq("teacher_id", teacherId)
    .single();
  if (!row) return { error: t(lang, "common.not_logged_in") };
  const { error } = await supabase
    .from("teacher_classes")
    .delete()
    .eq("id", assignmentId)
    .eq("madrasa_id", mine.madrasaId);
  if (error) return { error: t(lang, "student.err.update_failed") };
  await writeAudit(supabase, mine.madrasaId, mine.userId, "teacher_class_removed", {
    teacher_id: teacherId,
    class_id: row.class_id,
  });
  revalidatePath(`/departments/teachers/${teacherId}`);
  revalidatePath(`/departments/classes/${row.class_id}`);
  return { ok: true };
}
