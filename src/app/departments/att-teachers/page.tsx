/**
 * مرحلہ 7 — اساتذہ کی حاضری کا صفحہ (سرور صفحہ)
 * صرف اپنے مدرسے کے فعال اساتذہ نظر آتے ہیں — RLS پالیسی یہ یقین دلاتی ہے۔
 * میز ابھی نہ بنی ہو (migration 005 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  isValidPastOrTodayDate,
  todayInKarachi,
  type AttendanceStatus,
} from "@/lib/attendance";
import {
  DEPARTMENT_IDS,
  SECTION_IDS,
  type SectionId,
} from "@/lib/students";
import TeacherAttendanceForm, {
  type AttendanceTeacher,
} from "@/app/departments/att-teachers/TeacherAttendanceForm";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { urduDateLongFromDate } from "@/lib/urduFormat";

function formatDate(value: string): string {
  return urduDateLongFromDate(new Date(value + "T00:00:00"));
}

export default async function TeacherAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; department?: string; section?: string }>;
}) {
  const sp = await searchParams;
  const date =
    sp.date && isValidPastOrTodayDate(sp.date) ? sp.date : todayInKarachi();
  const department =
    sp.department && DEPARTMENT_IDS.includes(sp.department as never)
      ? sp.department
      : "all";
  // مرحلہ 52 — شعبے کا فلٹر (پہلے سے "سب")
  const supabase = await createClient();
  // مرحلہ 54 — اجازت والے شعبے (بنین / بنات)
  const [allowedSections, lang] = await Promise.all([
    getMyAllowedSections(supabase),
    getMyLanguage(),
  ]);
  const rawSection = sp.section ?? "all";
  const section: SectionId | "all" =
    (SECTION_IDS as string[]).includes(rawSection) &&
    allowedSections.has(rawSection as SectionId)
      ? (rawSection as SectionId)
      : "all";


  // رفتار: اساتذہ اور حاضری ایک ساتھ
  const teachersPromise = fetchAllRows(
    () => {
      let teachersQuery = supabase
        .from("teachers")
        .select("id, name, father_name, department, section, position")
        .eq("status", "active")
        .order("name", { ascending: true });
      if (department !== "all") {
        teachersQuery = teachersQuery.eq("department", department);
      }
      if (section !== "all") {
        teachersQuery = teachersQuery.eq("section", section);
      }
      if (allowedSections.size < 2) {
        teachersQuery = teachersQuery.eq(
          "section",
          [...allowedSections][0] ?? "__none__",
        );
      }
      return teachersQuery;
    },
  );

  const [
    { data: teachersData, error: teachersError },
    { data: attData, error: attError },
  ] = await Promise.all([
    teachersPromise,
    (async () => {
      const withTimes = await fetchAllRows(() =>
        supabase
          .from("teacher_attendance")
          .select("teacher_id, status, check_in, check_out")
          .eq("date", date),
      );
      if (!withTimes.error) return withTimes;
      // SQL 088 سے پہلے — وقت والے کھیت نہیں ہیں
      return fetchAllRows(() =>
        supabase
          .from("teacher_attendance")
          .select("teacher_id, status")
          .eq("date", date),
      );
    })(),
  ]);

  const tableMissing =
    (teachersError as { code?: string } | null)?.code === "42P01" ||
    (attError as { code?: string } | null)?.code === "42P01";

  const teachers = (teachersData ?? []) as AttendanceTeacher[];
  const existing: Record<string, AttendanceStatus> = {};
  const existingTimes: Record<string, { in: string; out: string }> = {};
  for (const r of (attData ?? []) as {
    teacher_id: string;
    status: AttendanceStatus;
    check_in?: string | null;
    check_out?: string | null;
  }[]) {
    existing[r.teacher_id] = r.status;
    existingTimes[r.teacher_id] = {
      in: (r.check_in ?? "").slice(0, 5),
      out: (r.check_out ?? "").slice(0, 5),
    };
  }

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/attendance" />
          <h2>{t(lang, "module.att-teachers")}</h2>
          <span className="page-count">{formatDate(date)}</span>
          <span className="spacer" />
          <Link className="btn-ghost" href="/departments/att-teachers/low">
            {t(lang, "att.low_staff_title")}
          </Link>
        </div>

        {tableMissing ? (
          <p className="empty-state">
            {t(lang, "att.table_missing.teachers")}
          </p>
        ) : teachersError || attError ? (
          <p className="empty-state">{t(lang, "att.load_error")}</p>
        ) : (
          <TeacherAttendanceForm
            key={`${date}-${department}-${section}`}
            teachers={teachers}
            existing={existing}
            existingTimes={existingTimes}
            date={date}
            department={department}
            section={section}
            allowedSections={[...allowedSections]}
            lang={lang}
          />
        )}

      </div>
    </div>
  );
}
