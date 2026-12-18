/**
 * مرحلہ 7 — اساتذہ کی حاضری کا Server Action (محفوظ کرنا)
 * ایک دن کی حاضری دوبارہ لگانے سے پرانی درست ہوتی ہے (upsert)، نقل نہیں بنتی۔
 * ہر کام سرور پر جانچا جاتا ہے؛ RLS پالیسیاں بھی ہر لکھنے پر لاگو ہوتی ہیں۔
 */
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getMyAllowedSections,
  isModuleAllowedForMe,
} from "@/lib/permissions";
import {
  ATTENDANCE_STATUSES,
  isAttendanceTimeOrderValid,
  isValidAttendanceTimeInput,
  isValidPastOrTodayDate,
  normalizeAttendanceTime,
  type AttendanceStatus,
} from "@/lib/attendance";
import { getMyMadrasa,
  type SectionId,
} from "@/lib/students";
import { isLang, t, type Lang } from "@/i18n/dictionary";

/** مرحلہ 106 — فارم کے چھپے ہوئے خانے سے زبان (نہ ملی تو اردو) */
function formLang(formData: FormData): Lang {
  const v =
    typeof formData.get("lang") === "string" ? formData.get("lang") : null;
  return isLang(v) && v !== "en" ? v : "ur";
}

type SaveResult =
  | {
      ok: true;
      summary: { present: number; absent: number; leave: number; sick: number };
    }
  | { error: string };

export async function saveTeacherAttendance(
  formData: FormData,
): Promise<SaveResult> {
  const lang = formLang(formData);
  const date = String(formData.get("date") ?? "");
  if (!isValidPastOrTodayDate(date)) {
    return { error: t(lang, "att.err.date_invalid") };
  }

  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "att-teachers"))) {
    return { error: t(lang, "common.not_allowed") };
  }

  // فارم سے status_<استاد-id> والے کھیت نکالیں
  const entries: {
    teacherId: string;
    status: AttendanceStatus;
    checkIn: string | null;
    checkOut: string | null;
  }[] = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("status_")) continue;
    const teacherId = key.slice("status_".length);
    const status = String(value);
    if (!ATTENDANCE_STATUSES.includes(status as AttendanceStatus)) continue;
    if (!/^[0-9a-f-]{36}$/i.test(teacherId)) continue;
    // وقتِ آمد / وقتِ روانگی — اختیاری، صرف حاضر کے لیے
    const inRaw = String(formData.get(`in_${teacherId}`) ?? "");
    const outRaw = String(formData.get(`out_${teacherId}`) ?? "");
    if (
      !isValidAttendanceTimeInput(inRaw) ||
      !isValidAttendanceTimeInput(outRaw)
    ) {
      return { error: t(lang, "att.err.time_invalid") };
    }
    const checkIn =
      status === "present" ? normalizeAttendanceTime(inRaw) : null;
    const checkOut =
      status === "present" ? normalizeAttendanceTime(outRaw) : null;
    if (!isAttendanceTimeOrderValid(checkIn, checkOut)) {
      return { error: t(lang, "att.err.time_order") };
    }
    entries.push({
      teacherId,
      status: status as AttendanceStatus,
      checkIn,
      checkOut,
    });
  }
  if (entries.length === 0) {
    return { error: t(lang, "att.err.none_marked.teachers") };
  }

  // صرف اپنے مدرسے کے فعال اساتذہ کی حاضری لگ سکتی ہے
  const { data: owned } = await supabase
    .from("teachers")
    .select("id, section")
    .eq("madrasa_id", mine.madrasaId)
    .eq("status", "active");
  // مرحلہ 54 — صرف اجازت والے شعبے کی حاضری لگ سکتی ہے
  const allowedSections = await getMyAllowedSections(supabase);
  const ownedIds = new Set(
    ((owned ?? []) as { id: string; section: string }[])
      .filter((s) =>
        allowedSections.has((s.section ?? "banat") as SectionId),
      )
      .map((s) => s.id as string),
  );

  const rows = entries
    .filter((e) => ownedIds.has(e.teacherId))
    .map((e) => ({
      madrasa_id: mine.madrasaId,
      teacher_id: e.teacherId,
      date,
      status: e.status,
      check_in: e.checkIn,
      check_out: e.checkOut,
      marked_by: mine.userId,
      updated_at: new Date().toISOString(),
    }));
  if (rows.length === 0) {
    return { error: t(lang, "att.err.verify.teachers") };
  }

  let { error } = await supabase
    .from("teacher_attendance")
    .upsert(rows, { onConflict: "madrasa_id,teacher_id,date" });
  if (
    error &&
    ((error as { code?: string }).code === "PGRST204" ||
      (error as { code?: string }).code === "42703" ||
      String(error.message ?? "").includes("check_in"))
  ) {
    // SQL 088 سے پہلے — وقت والے کھیت نہیں ہیں؛ حاضری پھر بھی لگے
    const plainRows = rows.map(
      ({ check_in: _in, check_out: _out, ...rest }) => rest,
    );
    ({ error } = await supabase
      .from("teacher_attendance")
      .upsert(plainRows, { onConflict: "madrasa_id,teacher_id,date" }));
  }
  if (error) {
    return { error: t(lang, "att.err.save_failed") };
  }

  const summary = { present: 0, absent: 0, leave: 0, sick: 0 };
  for (const r of rows) summary[r.status] += 1;

  // آڈٹ لاگ میں ایک اندراج — پورے دن کی حاضری کے لیے
  try {
    await supabase.from("audit_log").insert({
      madrasa_id: mine.madrasaId,
      user_id: mine.userId,
      action: "teacher_attendance_marked",
      details: {
        date,
        present: String(summary.present),
        absent: String(summary.absent),
        leave: String(summary.leave),
        sick: String(summary.sick),
        total: String(rows.length),
      },
    });
  } catch {
    /* آڈٹ ناکام ہو تو اصل کام نہیں رکتا */
  }

  revalidatePath("/departments/att-teachers");
  return { ok: true, summary };
}
