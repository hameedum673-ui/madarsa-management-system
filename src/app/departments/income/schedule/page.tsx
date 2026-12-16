/**
 * مرحلہ 37 — فیس کا شیڈول: فیس طے کرنا + ادا / بقایا فہرست (سرور صفحہ)
 * صرف اپنے مدرسے کی فیس اور طالبات نظر آتی ہیں — RLS پالیسی یہ یقین دلاتی ہے۔
 * میز ابھی نہ بنی ہو (migration 022 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 * قسطوں کو جوڑ کر دیکھا جاتا ہے — پوری رقم دی ہو تو ادا شدہ، کچھ دی ہو تو جزوی۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import {
  getMyAllowedSections,
  getMySectionFilter,
} from "@/lib/permissions";
import {
  DEPARTMENT_IDS,
  SECTION_IDS,
  type DepartmentId,
  type SectionId,
  type Student,
} from "@/lib/students";
import {
  currentMonthInKarachi,
  formatMonthUrdu,
  isValidMonth,
} from "@/lib/fees";
import { getActiveClasses } from "@/lib/classes";
import {
  dueStatus,
  feeForStudent,
  type FeeDueStatus,
  type FeeScheduleEntry,
  type FeeScheduleRow,
} from "@/lib/feeSchedule";
import { getMyLanguage } from "@/lib/language";
import { t, type Lang } from "@/i18n/dictionary";
import ScheduleForm from "@/app/departments/income/schedule/ScheduleForm";
import DeactivateButton from "@/app/departments/income/schedule/DeactivateButton";
import {
  feeReminderMessage,
  getMadrasaNameForMessage,
  messagePhone,
  whatsappLink,
} from "@/lib/whatsapp";
import { urduNumber } from "@/lib/urduFormat";
import {
  legacyPaidByStudent,
  parsePaidByStudent,
} from "@/lib/listTotals";

function money(value: number, lang: Lang): string {
  return t(lang, "common.money", { n: urduNumber(value) });
}

function statusBadgeClass(status: FeeDueStatus): string {
  if (status === "paid") return "badge";
  if (status === "partial") return "badge badge-partial";
  if (status === "unpaid") return "badge badge-withdrawn";
  return "badge badge-muted";
}

export default async function FeeSchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; section?: string; department?: string }>;
}) {
  const sp = await searchParams;
  const month =
    sp.month && isValidMonth(sp.month)
      ? sp.month
      : currentMonthInKarachi();

  const supabase = await createClient();
  // رفتار: زبان، شعبے، جماعتیں اور نام ایک ساتھ
  const [lang, allowedSections, classes, madrasaName] = await Promise.all([
    getMyLanguage(),
    // مرحلہ 54 — اجازت والے شعبے (بنین / بنات)
    getMyAllowedSections(supabase),
    getActiveClasses(supabase),
    getMadrasaNameForMessage(supabase),
  ]);
  // مرحلہ 55 — چنا ہوا شعبہ (بنین / بنات / سب)
  const section = getMySectionFilter(allowedSections, sp.section);
  const effectiveSections =
    section === "all" ? allowedSections : new Set<SectionId>([section]);
  // شعبہ جات کا فلٹر (پہلے سے "سب")
  const rawDepartment = sp.department ?? "all";
  const department: DepartmentId | "all" =
    (DEPARTMENT_IDS as string[]).includes(rawDepartment)
      ? (rawDepartment as DepartmentId)
      : "all";

  const schedulePromise = fetchAllRows(
    () => {
      let scheduleQuery = supabase
        .from("fee_schedule")
        .select("id, department, class_name, amount")
        .eq("status", "active")
        .order("department", { ascending: true })
        .order("class_name", { ascending: true });
      if (department !== "all")
        scheduleQuery = scheduleQuery.eq("department", department);
      return scheduleQuery;
    },
  );

  const tableMissingOf = (err: unknown) =>
    (err as { code?: string } | null)?.code === "42P01";

  const buildStudentsQuery = (columns: string) => {
    let q = supabase
      .from("students")
      .select(columns)
      .eq("status", "active")
      .order("registration_number", { ascending: true });
    if (allowedSections.size < 2) {
      q = q.eq("section", [...allowedSections][0] ?? "__none__");
    }
    // مرحلہ 55 — چنا ہوا شعبہ ہو تو صرف وہی شعبہ
    if (section !== "all") q = q.eq("section", section);
    if (department !== "all") q = q.eq("department", department);
    return q;
  };
  // رفتار (086): شیڈول، طلبہ اور ادا شدہ فیس ایک ساتھ — ادائیگیاں
  // فی طالب علم مجموعے میں، ساری رسیدیں نہیں آتیں
  const fetchStudents = async () => {
    let res = await fetchAllRows(() =>
      buildStudentsQuery(
        "id, name, father_name, registration_number, department, class_name, guardian_phone, whatsapp_number, fee_discount",
      ),
    );
    if (res.error) {
      // SQL 079 نہ چلی ہو تو رعایت کے بغیر فہرست لے لیں
      res = await fetchAllRows(() =>
        buildStudentsQuery(
          "id, name, father_name, registration_number, department, class_name, guardian_phone, whatsapp_number",
        ),
      );
    }
    return res;
  };
  const [
    { data: scheduleData, error: scheduleError },
    studentsRes,
    paidRpc,
  ] = await Promise.all([
    schedulePromise,
    fetchStudents(),
    supabase.rpc("get_fee_paid_by_student", { p_month: month }),
  ]);
  const tableMissing = tableMissingOf(scheduleError);
  const schedule = (scheduleData ?? []) as FeeScheduleRow[];
  const scheduleEntries: FeeScheduleEntry[] = schedule.map((s) => ({
    department: s.department,
    class_name: s.class_name,
    amount: s.amount,
  }));
  const { data: studentsData } = studentsRes;
  const students = (studentsData ?? []) as unknown as Pick<
    Student,
    | "id"
    | "name"
    | "father_name"
    | "registration_number"
    | "department"
    | "class_name"
    | "guardian_phone"
    | "whatsapp_number"
    | "fee_discount"
  >[];

  let paidByStudent = paidRpc.error
    ? null
    : parsePaidByStudent(paidRpc.data);
  if (paidByStudent === null) {
    // پرانا رستہ — SQL 086 نہ چلی ہو تو ساری ادائیگیاں حصوں میں
    const { data: paymentsData } = await fetchAllRows(() =>
      supabase
        .from("fee_payments")
        .select("student_id, amount")
        .eq("fee_month", month)
        .eq("status", "active"),
    );
    paidByStudent = legacyPaidByStudent(
      (paymentsData ?? []) as { student_id: string; amount: number }[],
    );
  }

  const dueRows = students.map((s) => {
    const expected = feeForStudent(
      scheduleEntries,
      s.department as DepartmentId,
      s.class_name,
      s.fee_discount,
    );
    const paid = paidByStudent.get(s.id) ?? 0;
    return { student: s, expected, paid, status: dueStatus(expected, paid) };
  });
  const counts = {
    paid: dueRows.filter((r) => r.status === "paid").length,
    partial: dueRows.filter((r) => r.status === "partial").length,
    unpaid: dueRows.filter((r) => r.status === "unpaid").length,
    unset: dueRows.filter((r) => r.status === "unset").length,
  };

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/income/fees" />
          <h2>{t(lang, "schedule.title")}</h2>
          <span className="page-count">
            {t(lang, "schedule.count_set", {
              n: urduNumber(schedule.length),
            })}
          </span>
        </div>

        {tableMissing ? (
          <p className="empty-state">
{t(lang, "schedule.table_missing")}
          </p>
        ) : scheduleError ? (
<p className="empty-state">{t(lang, "schedule.load_error")}</p>
        ) : (
          <>
            <h3 className="form-section-title">{t(lang, "schedule.set_title")}</h3>
            <ScheduleForm classes={classes} lang={lang} />

            <h3 className="form-section-title">{t(lang, "schedule.set_list_title")}</h3>
            {schedule.length === 0 ? (
              <p className="empty-state">
{t(lang, "schedule.empty")}
              </p>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "col.dept")}</th>
                      <th>{t(lang, "col.class")}</th>
                      <th>{t(lang, "schedule.col_monthly")}</th>
                      <th>{t(lang, "col.action")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schedule.map((s) => (
                      <tr key={s.id}>
                        <td>{t(lang, `dept.${s.department}`)}</td>
                        <td>{s.class_name === "" ? t(lang, "schedule.whole_dept") : s.class_name}</td>
                        <td>{money(s.amount, lang)}</td>
                        <td>
                          <DeactivateButton id={s.id} lang={lang} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <h3 className="form-section-title">{t(lang, "schedule.due_title")}</h3>
            <AutoFilterForm action="/departments/income/schedule" className="att-controls">
              <label className="field">
                <span className="field-label">{t(lang, "fees.month")}</span>
                <input
                  className="field-input"
                  type="month"
                  name="month"
                  defaultValue={month}
                />
              </label>
              <label className="field">
                <span className="field-label">{t(lang, "col.dept")}</span>
                <select
                  className="field-input"
                  name="department"
                  defaultValue={department}
                >
                  <option value="all">{t(lang, "common.all")}</option>
                  {DEPARTMENT_IDS.map((d) => (
                    <option key={d} value={d}>
                      {t(lang, `dept.${d}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">{t(lang, "students.section_filter")}</span>
                <select
                  className="field-input"
                  name="section"
                  defaultValue={section}
                >
                  <option value="all">{t(lang, "common.all")}</option>
                  {SECTION_IDS.filter((s) => allowedSections.has(s)).map((s) => (
                    <option key={s} value={s}>
    {t(lang, `section.${s}`)}
                    </option>
                  ))}
                </select>
              </label>
              <span className="spacer" />
              <span className="page-count">
                {t(lang, "schedule.counts_line", {
                  month: formatMonthUrdu(month),
                  paid: urduNumber(counts.paid),
                  partial: urduNumber(counts.partial),
                  unpaid: urduNumber(counts.unpaid),
                  unset: urduNumber(counts.unset),
                })}
              </span>
            </AutoFilterForm>
            <p className="sub">
{t(lang, "schedule.hint")}
            </p>

            {dueRows.length === 0 ? (
              <p className="empty-state">
{t(lang, "fees.no_students")}
              </p>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "col.reg")}</th>
                      <th>{t(lang, "col.name")}</th>
                      <th>{t(lang, "col.father")}</th>
                      <th>{t(lang, "col.dept")}</th>
                      <th>{t(lang, "col.class")}</th>
                      <th>{t(lang, "schedule.col_expected")}</th>
                      <th>{t(lang, "schedule.col_paid")}</th>
                      <th>{t(lang, "col.status")}</th>
                      <th>{t(lang, "schedule.col_message")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dueRows.map((r) => {
                      // مرحلہ 44 — بقایا / جزوی فیس کی WhatsApp یاد دہانی
                      const reminderLink =
                        (r.status === "unpaid" || r.status === "partial") &&
                        r.expected !== null
                          ? whatsappLink(
                              messagePhone(
                                r.student.guardian_phone,
                                r.student.whatsapp_number,
                              ),
                              feeReminderMessage({
                                madrasaName,
                                studentName: r.student.name,
                                monthUrdu: formatMonthUrdu(month),
                                expected: r.expected,
                                paid: r.paid,
                              }),
                            )
                          : null;
                      return (
                        <tr key={r.student.id}>
                          <td>
                            <Link
                              href={`/departments/students/${r.student.id}`}
                            >
                              {r.student.registration_number}
                            </Link>
                          </td>
                          <td>
                            <Link
                              href={`/departments/students/${r.student.id}`}
                            >
                              {r.student.name}
                            </Link>
                          </td>
                          <td>{r.student.father_name}</td>
                          <td>
                            {t(lang, `dept.${r.student.department}`)}
                          </td>
                          <td>{r.student.class_name ?? "—"}</td>
                          <td>
{r.expected === null ? "—" : money(r.expected, lang)}
                          </td>
                          <td>{money(r.paid, lang)}</td>
                          <td>
                            <span className={statusBadgeClass(r.status)}>
{t(lang, `schedule.due.${r.status}`)}
                            </span>
                          </td>
                          <td>
                            {r.status === "unpaid" ||
                            r.status === "partial" ? (
                              reminderLink ? (
                                <a
                                  className="btn-ghost"
                                  href={reminderLink}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {t(lang, "schedule.whatsapp_send")}
                                </a>
                              ) : (
                                t(lang, "schedule.no_phone")
                              )
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
