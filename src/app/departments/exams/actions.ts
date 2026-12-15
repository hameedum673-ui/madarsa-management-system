/**
 * مرحلہ 10 — امتحانات کے Server Actions (نیا امتحان / نمبر درج کرنا)
 * ہر کام سرور پر جانچا جاتا ہے؛ RLS پالیسیاں بھی ہر لکھنے پر لاگو ہوتی ہیں۔
 * غلط نمبر دوبارہ لکھ کر درست ہو جاتا ہے (upsert) — نتائج کبھی حذف نہیں ہوتے۔
 */
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getMyAllowedSections,
  isModuleAllowedForMe,
} from "@/lib/permissions";
import { isLang, t, type Lang } from "@/i18n/dictionary";
import {
  DEPARTMENT_IDS,
  SECTION_IDS,
  getMyMadrasa,
  type DepartmentId,
  type SectionId,
} from "@/lib/students";
import { EXAM_TYPE_IDS, type ExamType } from "@/lib/exams";
import { deriveAcademicYearId } from "@/lib/academicYears";
import { parseNumber } from "@/lib/parseNumber";

/** مرحلہ 109 — فارم کے چھپے ہوئے خانے سے زبان (نہ ملی تو اردو) */
function formLang(formData: FormData): Lang {
  const v =
    typeof formData.get("lang") === "string" ? formData.get("lang") : null;
  return isLang(v) && v !== "en" ? v : "ur";
}

type ActionResult = { ok: true } | { error: string };
type AddResult = { ok: true; id: string } | { error: string };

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

/** مضامین کی فہرست — اردو کوما (،) اور انگریزی کوما (,) دونوں چلتے ہیں */
function parseSubjects(value: string): string[] {
  const parts = value
    .split(/[،,]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return [...new Set(parts)];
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

/** نیا امتحان بنائیں */
export async function addExam(formData: FormData): Promise<AddResult> {
  const lang = formLang(formData);
  const name = clean(formData.get("name"), 200);
  const examDate = clean(formData.get("exam_date"), 10);
  const department = clean(formData.get("department"), 20);
  const section = clean(formData.get("section"), 20);
  const examType = clean(formData.get("exam_type"), 20);
  const className = clean(formData.get("class_name"), 100);
  const subjects = parseSubjects(clean(formData.get("subjects"), 1000));

  if (!name) return { error: t(lang, "exam.err.name_required") };
  if (!DEPARTMENT_IDS.includes(department as DepartmentId))
    return { error: t(lang, "exam.err.dept_invalid") };
  if (!SECTION_IDS.includes(section as SectionId))
    return { error: t(lang, "exam.err.section_invalid") };
  if (!EXAM_TYPE_IDS.includes(examType as ExamType))
    return { error: t(lang, "exam.err.type_invalid") };
  if (!validDate(examDate))
    return { error: t(lang, "exam.err.date_invalid") };
  if (!notFuture(examDate))
    return { error: t(lang, "exam.err.date_future") };
  if (subjects.length === 0)
    return { error: t(lang, "exam.err.subjects_empty") };
  if (subjects.length > 10)
    return { error: t(lang, "exam.err.subjects_max") };

  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "exams"))) {
    return { error: t(lang, "common.not_allowed") };
  }

  // مرحلہ 54 — بند شعبے میں امتحان نہیں بن سکتا
  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has(section as SectionId))
    return { error: t(lang, "exam.err.section_denied_add") };

  const { data, error } = await supabase
    .from("exams")
    .insert({
      madrasa_id: mine.madrasaId,
      name,
      exam_date: examDate,
      department: department as DepartmentId,
      section: section as SectionId,
      exam_type: examType as ExamType,
      class_name: className || null,
      subjects,
      created_by: mine.userId,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: t(lang, "exam.err.save_failed") };
  }

  // مرحلہ 57 — سال امتحان کی تاریخ سے خود لگتا ہے۔ الگ اپ ڈیٹ اس لیے
  // کہ migration 057 ابھی نہ چلی ہو تو بھی امتحان بچ جائے — سال اگلی
  // ترمیم پر لگ جائے گا۔
  const yearId = await deriveAcademicYearId(
    supabase,
    mine.madrasaId,
    examDate,
  );
  if (yearId) {
    try {
      await supabase
        .from("exams")
        .update({ academic_year_id: yearId })
        .eq("id", data.id as string)
        .eq("madrasa_id", mine.madrasaId);
    } catch {
      /* migration 057 نہ چلی ہو — امتحان پھر بھی بچ گیا */
    }
  }

  await writeAudit(supabase, mine.madrasaId, mine.userId, "exam_created", {
    exam_id: data.id as string,
    name,
  });

  revalidatePath("/departments/exams");
  return { ok: true, id: data.id as string };
}

/** مرحلہ 71 — موجودہ امتحان میں ترمیم — صرف نام، تاریخ، قسم، مضامین */
export async function updateExam(
  examId: string,
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const name = clean(formData.get("name"), 200);
  const examDate = clean(formData.get("exam_date"), 10);
  const examType = clean(formData.get("exam_type"), 20);
  const subjects = parseSubjects(clean(formData.get("subjects"), 1000));

  if (!name) return { error: t(lang, "exam.err.name_required") };
  if (!EXAM_TYPE_IDS.includes(examType as ExamType))
    return { error: t(lang, "exam.err.type_invalid") };
  if (!validDate(examDate))
    return { error: t(lang, "exam.err.date_invalid") };
  if (!notFuture(examDate))
    return { error: t(lang, "exam.err.date_future") };
  if (subjects.length === 0)
    return { error: t(lang, "exam.err.subjects_empty") };
  if (subjects.length > 10)
    return { error: t(lang, "exam.err.subjects_max") };

  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "exams"))) {
    return { error: t(lang, "common.not_allowed") };
  }

  // صرف اپنے مدرسے کا امتحان
  const { data: exam, error: examError } = await supabase
    .from("exams")
    .select("id, subjects, section")
    .eq("id", examId)
    .eq("madrasa_id", mine.madrasaId)
    .single();
  if (examError || !exam) {
    return { error: t(lang, "exam.err.not_found") };
  }
  // مرحلہ 54 — بند شعبے کا امتحان نہیں بدلا جا سکتا
  const allowedSections = await getMyAllowedSections(supabase);
  if (
    !allowedSections.has(((exam.section as string | null) ?? "banat") as SectionId)
  )
    return { error: t(lang, "exam.err.section_denied_edit") };

  // ہٹائے جانے والے مضامین — جن کے نمبر درج ہوں، وہ نہیں ہٹ سکتے
  const oldSubjects = (exam.subjects as string[]) ?? [];
  const removed = oldSubjects.filter((s) => !subjects.includes(s));
  if (removed.length > 0) {
    const { data: marked } = await supabase
      .from("exam_results")
      .select("subject")
      .eq("madrasa_id", mine.madrasaId)
      .eq("exam_id", examId)
      .in("subject", removed)
      .limit(1);
    const blocked = (marked ?? [])[0]?.subject as string | undefined;
    if (blocked) {
      return {
        error: t(lang, "exam.err.subject_blocked", { subject: blocked }),
      };
    }
  }

  const { error } = await supabase
    .from("exams")
    .update({
      name,
      exam_date: examDate,
      exam_type: examType as ExamType,
      subjects,
    })
    .eq("id", examId)
    .eq("madrasa_id", mine.madrasaId);
  if (error) {
    return { error: t(lang, "exam.err.update_failed") };
  }

  // مرحلہ 57 — تاریخ بدلی ہو تو سال دوبارہ نکلتا ہے (نہ بدلی ہو تو
  // وہی سال پھر لگتا ہے)۔ migration 057 نہ چلی ہو تو خاموشی سے
  // چھوڑ دیں — ترمیم پھر بھی بچ گئی۔
  const yearId = await deriveAcademicYearId(
    supabase,
    mine.madrasaId,
    examDate,
  );
  if (yearId) {
    try {
      await supabase
        .from("exams")
        .update({ academic_year_id: yearId })
        .eq("id", examId)
        .eq("madrasa_id", mine.madrasaId);
    } catch {
      /* migration 057 نہ چلی ہو — ترمیم پھر بھی بچ گئی */
    }
  }

  await writeAudit(supabase, mine.madrasaId, mine.userId, "exam_updated", {
    exam_id: examId,
    name,
  });

  revalidatePath(`/departments/exams/${examId}`);
  revalidatePath("/departments/exams");
  return { ok: true };
}

/**
 * نمبر درج کریں — فارم میں ہر خانے کا نام marks_<طالبہ کا id>_<مضمون کا نمبر>
 * خالی خانہ چھوڑا جائے تو اس مضمون کا نمبر نہیں بدلتا؛ 0 سے 100 تک عدد درست ہے۔
 */
export async function saveMarks(
  examId: string,
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "exams"))) {
    return { error: t(lang, "common.not_allowed") };
  }

  // صرف اپنے مدرسے کا امتحان
  const { data: exam, error: examError } = await supabase
    .from("exams")
    .select("id, subjects, department, section, class_name")
    .eq("id", examId)
    .eq("madrasa_id", mine.madrasaId)
    .single();

  if (examError || !exam) {
    return { error: t(lang, "exam.err.not_found") };
  }

  const subjects = (exam.subjects as string[]) ?? [];
  if (subjects.length === 0) {
    return { error: t(lang, "exam.err.no_subjects") };
  }
  // مرحلہ 54 — بند شعبے کے امتحان میں نمبر نہیں درج ہو سکتے
  const allowedSections = await getMyAllowedSections(supabase);
  if (
    !allowedSections.has(((exam.section as string | null) ?? "banat") as SectionId)
  )
    return { error: t(lang, "exam.err.section_denied_marks") };

  // اس امتحان کی طالبات — اسی شعبے کی فعال طالبات (جماعت لکھی ہو تو وہی جماعت)
  let studentQuery = supabase
    .from("students")
    .select("id, name")
    .eq("madrasa_id", mine.madrasaId)
    .eq("department", exam.department as string)
    .eq("status", "active");
  // مرحلہ 52 — صرف اسی شعبے کی طالبات (پرانا امتحان ہو تو شعبہ خالی
  // ہو سکتا ہے — اس صورت میں یہ جانچ نہیں لگتی)
  if (exam.section) {
    studentQuery = studentQuery.eq("section", exam.section as string);
  } else {
    studentQuery = studentQuery.in("section", [...allowedSections]);
  }
  if (exam.class_name) {
    studentQuery = studentQuery.eq("class_name", exam.class_name as string);
  }
  const { data: students } = await studentQuery;
  const allowedIds = new Set((students ?? []).map((s) => s.id as string));
  const studentNames = new Map(
    (students ?? []).map((s) => [s.id as string, s.name as string]),
  );
  let filledSkipped = 0;

  const rows: {
    madrasa_id: string;
    exam_id: string;
    student_id: string;
    subject: string;
    marks_obtained: number;
  }[] = [];

  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("marks_")) continue;
    const rest = key.slice("marks_".length);
    const sep = rest.lastIndexOf("_");
    if (sep <= 0) continue;
    const studentId = rest.slice(0, sep);
    const subjectIndex = Number(rest.slice(sep + 1));
    if (!allowedIds.has(studentId)) {
      if (typeof value === "string" && value.trim() !== "") filledSkipped++;
      continue;
    }
    if (!Number.isInteger(subjectIndex) || subjectIndex < 0 || subjectIndex >= subjects.length)
      continue;
    const raw = typeof value === "string" ? value.trim() : "";
    if (raw === "") continue; // خالی خانہ = نمبر نہیں بدلنا
    // اردو/عربی ہندسے بھی چلیں (۸۵ = 85) — اردو کی بورڈ سے لکھے نمبر ضائع نہ ہوں
    const marks = parseNumber(raw);
    if (!Number.isInteger(marks) || marks < 0 || marks > 100) {
      return {
        error: t(lang, "exam.err.marks_invalid_named", {
          student: studentNames.get(studentId) ?? "",
          subject: subjects[subjectIndex],
        }),
      };
    }
    rows.push({
      madrasa_id: mine.madrasaId,
      exam_id: examId,
      student_id: studentId,
      subject: subjects[subjectIndex],
      marks_obtained: marks,
    });
  }

  if (rows.length === 0) {
    return {
      error:
        filledSkipped > 0
          ? t(lang, "exam.err.marks_wrong_section")
          : t(lang, "exam.err.marks_empty"),
    };
  }

  const { error } = await supabase
    .from("exam_results")
    .upsert(rows, { onConflict: "madrasa_id,exam_id,student_id,subject" });

  if (error) {
    return { error: t(lang, "exam.err.marks_save_failed") };
  }

  await writeAudit(supabase, mine.madrasaId, mine.userId, "marks_saved", {
    exam_id: examId,
    count: String(rows.length),
  });

  revalidatePath(`/departments/exams/${examId}`);
  return { ok: true };
}

/** ڈیٹ شیٹ محفوظ کریں (14-12-2026) — ہر مضمون کی تاریخ و وقت */
export async function saveDateSheet(
  examId: string,
  formData: FormData,
): Promise<ActionResult> {
  const lang = formLang(formData);
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "exams"))) {
    return { error: t(lang, "common.not_allowed") };
  }

  const { data: exam } = await supabase
    .from("exams")
    .select("subjects, section")
    .eq("id", examId)
    .eq("madrasa_id", mine.madrasaId)
    .maybeSingle();
  if (!exam) return { error: t(lang, "common.not_allowed") };
  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has(exam.section as SectionId)) {
    return { error: t(lang, "common.not_allowed") };
  }

  const subjects = (exam.subjects ?? []) as string[];
  const sheet = subjects
    .map((subject, i) => ({
      subject,
      date: clean(formData.get(`date_${i}`), 10),
      time: clean(formData.get(`time_${i}`), 10),
    }))
    .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date));

  const { error } = await supabase
    .from("exams")
    .update({ date_sheet: sheet, updated_at: new Date().toISOString() })
    .eq("id", examId)
    .eq("madrasa_id", mine.madrasaId);
  if (error) {
    if (error.code === "PGRST204")
      return { error: t(lang, "exam.datesheet.err_sql") };
    return { error: t(lang, "student.err.update_failed") };
  }

  await writeAudit(supabase, mine.madrasaId, mine.userId, "exam_datesheet_saved", {
    exam_id: examId,
  });
  revalidatePath(`/departments/exams/${examId}/datesheet`);
  revalidatePath(`/departments/exams/${examId}`);
  return { ok: true };
}
