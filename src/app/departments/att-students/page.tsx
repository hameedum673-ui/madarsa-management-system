/**
 * مرحلہ 6 — طلبہ کی حاضری کا صفحہ (سرور صفحہ)
 * صرف اپنے مدرسے کی فعال طالبات نظر آتی ہیں — RLS پالیسی یہ یقین دلاتی ہے۔
 * میز ابھی نہ بنی ہو (migration 004 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { createClient } from "@/lib/supabase/server";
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
import AttendanceForm, {
  type AttendanceStudent,
} from "@/app/departments/att-students/AttendanceForm";
import { getActiveClasses } from "@/lib/classes";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";

function formatDate(value: string): string {
  return new Date(value + "T00:00:00").toLocaleDateString("ur-PK", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; department?: string; section?: string; class?: string }>;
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
  const [allowedSections, lang, classes] = await Promise.all([
    getMyAllowedSections(supabase),
    getMyLanguage(),
    getActiveClasses(supabase),
  ]);
  const rawSection = sp.section ?? "all";
  const section: SectionId | "all" =
    (SECTION_IDS as string[]).includes(rawSection) &&
    allowedSections.has(rawSection as SectionId)
      ? (rawSection as SectionId)
      : "all";
  // جماعت والا فلٹر — طلبہ والی فہرست جیسا (نام کی تصدیق فعال جماعتوں سے)
  const rawClass = (sp.class ?? "all").trim();
  const className: string | "all" =
    rawClass !== "all" && classes.some((c) => c.name === rawClass)
      ? rawClass
      : "all";


  let studentsQuery = supabase
    .from("students")
    .select("id, registration_number, name, father_name, department, section, class_name")
    .eq("status", "active")
    .order("name", { ascending: true });
  if (department !== "all") {
    studentsQuery = studentsQuery.eq("department", department);
  }
  if (section !== "all") {
    studentsQuery = studentsQuery.eq("section", section);
  }
  if (className !== "all") {
    studentsQuery = studentsQuery.eq("class_name", className);
  }
  if (allowedSections.size < 2) {
    studentsQuery = studentsQuery.eq(
      "section",
      [...allowedSections][0] ?? "__none__",
    );
  }
  const { data: studentsData, error: studentsError } = await studentsQuery;

  const { data: attData, error: attError } = await supabase
    .from("student_attendance")
    .select("student_id, status")
    .eq("date", date);

  const tableMissing =
    (studentsError as { code?: string } | null)?.code === "42P01" ||
    (attError as { code?: string } | null)?.code === "42P01";

  const students = (studentsData ?? []) as AttendanceStudent[];
  const existing: Record<string, AttendanceStatus> = {};
  for (const r of (attData ?? []) as {
    student_id: string;
    status: AttendanceStatus;
  }[]) {
    existing[r.student_id] = r.status;
  }

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/attendance" />
          <h2>{t(lang, "module.att-students")}</h2>
          <span className="page-count">{formatDate(date)}</span>
          <span className="spacer" />
          <Link
            className="btn-ghost"
            href={`/departments/att-students/absent?date=${date}`}
          >
            {t(lang, "att.absent_title")}
          </Link>
          <Link className="btn-ghost" href="/departments/att-students/low">
            {t(lang, "att.low_title")}
          </Link>
        </div>

        {tableMissing ? (
          <p className="empty-state">
            {t(lang, "att.table_missing.students")}
          </p>
        ) : studentsError || attError ? (
          <p className="empty-state">{t(lang, "att.load_error")}</p>
        ) : (
          <AttendanceForm
            key={`${date}-${department}-${section}-${className}`}
            students={students}
            existing={existing}
            date={date}
            department={department}
            section={section}
            classes={classes}
            className={className}
            allowedSections={[...allowedSections]}
            lang={lang}
          />
        )}

      </div>
    </div>
  );
}
