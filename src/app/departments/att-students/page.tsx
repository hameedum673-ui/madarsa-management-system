/**
 * مرحلہ 6 — طلبہ کی حاضری کا صفحہ (سرور صفحہ)
 * صرف اپنے مدرسے کی فعال طالبات نظر آتی ہیں — RLS پالیسی یہ یقین دلاتی ہے۔
 * میز ابھی نہ بنی ہو (migration 004 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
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
  DEPARTMENT_LABELS,
  SECTION_IDS,
  SECTION_LABELS,
  getMyMadrasaName,
  type DepartmentId,
  type SectionId,
} from "@/lib/students";
import { classAttendanceSummary } from "@/lib/classAttendance";
import {
  classAttRowsFromCounts,
  parseClassAttSummary,
} from "@/lib/listTotals";
import { classAttendanceMessage, whatsappShareLink } from "@/lib/whatsapp";
import AttendanceForm, {
  type AttendanceStudent,
} from "@/app/departments/att-students/AttendanceForm";
import { getActiveClasses } from "@/lib/classes";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { urduDateLongFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string): string {
  return urduDateLongFromDate(new Date(value + "T00:00:00"));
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


  // ساری قطاریں حصوں میں — فہرست اور جماعت وار خلاصہ 1000 پر نہ رکیں
  const makeStudentsQuery = () => {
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
    return studentsQuery;
  };
  // آج کی جماعت وار حاضری — فلٹر سے الگ، صرف شعبے کی اجازت لاگو
  const makeSummaryQuery = () => {
    let summaryQuery = supabase
      .from("students")
      .select("id, department, section, class_name")
      .eq("status", "active");
    if (allowedSections.size < 2) {
      summaryQuery = summaryQuery.eq("section", [...allowedSections][0] ?? "__none__");
    }
    return summaryQuery;
  };
  // رفتار (086): جماعت وار خلاصہ RPC سے گنتیوں میں — سارے طلبہ دوبارہ
  // نہیں آتے۔ نہ چلے تو نیچے پرانا رستہ خلاصے کے طلبہ منگواتا ہے۔
  const [
    { data: studentsData, error: studentsError },
    { data: attData, error: attError },
    summaryRpc,
    madrasaName,
  ] = await Promise.all([
    fetchAllRows(makeStudentsQuery),
    fetchAllRows(() =>
      supabase.from("student_attendance").select("student_id, status").eq("date", date),
    ),
    supabase.rpc("get_class_attendance_summary", { p_date: date }),
    getMyMadrasaName(supabase),
  ]);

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

  const summaryCounts = summaryRpc.error
    ? null
    : parseClassAttSummary(summaryRpc.data);
  const summaryRows = summaryCounts
    ? classAttRowsFromCounts(summaryCounts)
    : classAttendanceSummary(
        ((await fetchAllRows(makeSummaryQuery)).data ?? []) as {
          id: string;
          department: string;
          section: string;
          class_name: string | null;
        }[],
        existing,
      );
  const rowLabel = (r: (typeof summaryRows)[number]) =>
    `${DEPARTMENT_LABELS[r.department as DepartmentId] ?? r.department} — ${r.className || "—"} (${SECTION_LABELS[r.section as SectionId] ?? r.section})`;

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
          <>
          {summaryRows.length > 0 && (
            <div className="attention-box" style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong>{t(lang, "att.today_title")} — {formatDate(date)}</strong>
                <span className="spacer" />
                <a
                  className="btn-ghost"
                  href={whatsappShareLink(classAttendanceMessage({
                    madrasaName: madrasaName ?? "",
                    dateLabel: formatDate(date),
                    rows: summaryRows.map((r) => ({ label: rowLabel(r), present: r.present, total: r.total, percentage: r.percentage })),
                  }))}
                  target="_blank"
                  rel="noreferrer"
                >
                  WhatsApp
                </a>
              </div>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "att.today_class")}</th>
                      <th>{t(lang, "att.today_present_total")}</th>
                      <th>{t(lang, "att.low_percentage")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaryRows.map((r) => (
                      <tr key={`${r.department}-${r.section}-${r.className}`}>
                        <td>{rowLabel(r)}</td>
                        <td>{urduNumber(r.present)} / {urduNumber(r.total)}</td>
                        <td>
                          {r.percentage === null ? (
                            <span>{t(lang, "att.today_not_marked")}</span>
                          ) : (
                            <strong style={r.percentage < 75 ? { color: "#c62828" } : undefined}>
                              {r.percentage.toFixed(1)}٪
                            </strong>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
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
          </>
        )}

      </div>
    </div>
  );
}
