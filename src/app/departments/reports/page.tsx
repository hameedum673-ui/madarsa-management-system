/**
 * مرحلہ 29 — رپورٹس (سرور صفحہ، صرف دیکھنے کے لیے)
 * کوئی نئی میز نہیں، کوئی SQL نہیں — خلاصہ موجودہ ڈیٹا سے بنتا ہے:
 * طلبہ (شعبہ وار)، اساتذہ/عملہ، آج کی حاضری، امتحانات، اس مہینے کا مالی
 * خلاصہ، اطلاعات اور دستاویزات۔ زکوٰۃ اور عشر وکالت کے اصول پر آمدنی
 * میں گنے جاتے ہیں (درستی 13-12-2026 — پہلے زکوٰۃ الگ فنڈ تھی اور
 * بیلنس ماہانہ حسابات سے مختلف آتا تھا)۔ منسوخ ریکارڈ نہیں گنے جاتے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import PrintButton from "@/components/PrintButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import {
  getMyAllowedSections,
  getMySectionFilter,
} from "@/lib/permissions";
import { todayInKarachi } from "@/lib/attendance";
import {
  currentMonthInKarachi,
  formatMonthUrdu,
} from "@/lib/fees";
import {
  DEPARTMENT_IDS,
  SECTION_IDS,
  getMyMadrasaName,
  getMyMadrasaAddress,
  type DepartmentId,
  type SectionId,
} from "@/lib/students";
import { t } from "@/i18n/dictionary";
import { getMyLanguage } from "@/lib/language";
import { whatsappShareLink } from "@/lib/whatsapp";
import type { FeeScheduleEntry } from "@/lib/feeSchedule";
import {
  legacyFinanceReport,
  legacyReportsSummary,
  parseFinanceReport,
  parseReportsSummary,
  sectionParam,
  type FinanceReport,
  type ReportsSummary,
} from "@/lib/reportTotals";
import { urduDateShort, urduNumber } from "@/lib/urduFormat";

/** "2026-11" کا اگلا مہینہ — "2026-12-01" */
function nextMonthStart(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m, 1);
  return d.toISOString().slice(0, 7) + "-01";
}

function formatDate(value: string): string {
  return urduDateShort(value);
}

/** "2026-12-15" → "15-12-2026" (DD-MM-YYYY) */
function formatDateDMY(value: string): string {
  const [y, m, d] = value.slice(0, 10).split("-");
  return d && m && y ? `${d}-${m}-${y}` : value;
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; admissions_month?: string }>;
}) {
  const supabase = await createClient();
  // مرحلہ 55 — چنا ہوا شعبہ (بنین / بنات / سب)
  const [lang, allowedSections, madrasaNameRaw, madrasaAddress] =
    await Promise.all([
    getMyLanguage(),
    getMyAllowedSections(supabase),
    getMyMadrasaName(supabase),
    getMyMadrasaAddress(supabase),
  ]);
  const money = (value: number): string =>
    t(lang, "common.money", { n: urduNumber(value) });
  const madrasaName = madrasaNameRaw ?? t(lang, "app.name");
  const sp = await searchParams;
  const section = getMySectionFilter(allowedSections, sp.section);
  const effectiveSections =
    section === "all" ? allowedSections : new Set<SectionId>([section]);
  const today = todayInKarachi();
  const month = currentMonthInKarachi();
  // نئے داخلوں کا مہینہ (15-12-2026) — الگ پیرامیٹر، باقی رپورٹ
  // موجودہ مہینے کی ہی رہتی ہے۔
  const admissionsMonth =
    sp.admissions_month && /^\d{4}-\d{2}$/.test(sp.admissions_month)
      ? sp.admissions_month
      : month;
  const admissionsMonthStart = `${admissionsMonth}-01`;
  const admissionsMonthEnd = nextMonthStart(admissionsMonth);
  const monthStart = `${month}-01`;
  const monthEnd = nextMonthStart(month);

  // رفتار (SQL 085): گنتیاں اور مالی خلاصہ دو سوالوں میں — RPC نہ
  // چلیں (SQL ابھی نہیں چلی) یا شکل ٹھیک نہ ہو تو پرانا رستہ ساری
  // قطاریں منگوا کر وہی عدد بنائے گا۔ آج کی فیس اور نئے داخلوں کی
  // فہرستیں دکھانی ہیں، اس لیے وہ قطاریں ویسے ہی آتی ہیں (ایک دن /
  // ایک مہینے کی حد میں)۔ چاروں سوال ایک ساتھ چلتے ہیں۔
  const rpcSection = sectionParam(effectiveSections);
  const [
    summaryRpc,
    financeRpc,
    { data: todayFeesData, error: todayFeesError },
    { data: newAdmissionsData, error: newAdmissionsError },
  ] = await Promise.all([
    (async (): Promise<ReportsSummary | null> => {
      try {
        const { data, error } = await supabase.rpc("get_reports_summary", {
          p_today: today,
          p_month: month,
          p_section: rpcSection,
        });
        if (error) return null;
        return parseReportsSummary(data, DEPARTMENT_IDS);
      } catch {
        return null;
      }
    })(),
    (async (): Promise<FinanceReport | null> => {
      try {
        const { data, error } = await supabase.rpc("get_finance_report", {
          p_from: monthStart,
          p_to: monthEnd,
          p_fee_by: "fee_month",
          p_section: rpcSection,
          p_voided: false,
          p_by_month: false,
        });
        if (error) return null;
        return parseFinanceReport(data);
      } catch {
        return null;
      }
    })(),
    fetchAllRows(() =>
      supabase
        .from("fee_payments")
        .select("id, amount, receipt_number, fee_month, students(name, class_name, section)")
        .eq("payment_date", today)
        .eq("status", "active")
        .order("created_at", { ascending: true }),
    ),
    fetchAllRows(() =>
      supabase
        .from("students")
        .select(
          "id, name, father_name, department, class_name, section, admission_date, registration_number, status",
        )
        .gte("admission_date", admissionsMonthStart)
        .lt("admission_date", admissionsMonthEnd)
        .order("admission_date", { ascending: true }),
    ),
  ]);

  // آج وصول ہوئی فیس کی فہرست (15-12-2026) — ادائیگی آج ہوئی ہو،
  // فیس کسی بھی مہینے کی ہو؛ مجموعہ خلاصے والی آج کی وصولی ہی ہے۔
  const todayFees = ((todayFeesData ?? []) as unknown as {
    id: string;
    amount: number;
    receipt_number: string | null;
    fee_month: string;
    students: { name: string; class_name: string | null; section: string } | null;
  }[]).filter((f) =>
    effectiveSections.has((f.students?.section ?? "banat") as SectionId),
  );
  // اس مہینے کے نئے داخلے (15-12-2026)
  const newAdmissions = ((newAdmissionsData ?? []) as {
    id: string;
    name: string;
    father_name: string | null;
    department: DepartmentId;
    class_name: string | null;
    section: string;
    admission_date: string;
    registration_number: string | null;
    status: string;
  }[]).filter((s) =>
    effectiveSections.has((s.section ?? "banat") as SectionId),
  );

  let summary = summaryRpc;
  let finance = financeRpc;
  let tableMissing = [todayFeesError, newAdmissionsError].some(
    (e) => (e as { code?: string } | null)?.code === "42P01",
  );
  if (!summary || !finance) {
    // پرانا رستہ — ساری قطاریں حصوں میں (fetchAllRows)، حساب ویسا ہی
    const [
      { data: studentsData, error: studentsError },
      { data: teachersData, error: teachersError },
      { data: staffData, error: staffError },
      { data: attStudentsData, error: attStudentsError },
      { data: attTeachersData, error: attTeachersError },
      { data: examsData, error: examsError },
      { data: resultsData, error: resultsError },
      { data: feesData, error: feesError },
      { data: donationsData, error: donationsError },
      { data: expensesData, error: expensesError },
      { data: zakatData, error: zakatError },
      { data: ushrData, error: ushrError },
      { data: noticesData, error: noticesError },
      { data: documentsData, error: documentsError },
      { data: scheduleData },
    ] = await Promise.all([
      (async () => {
        const withDiscount = await fetchAllRows(() =>
          supabase
            .from("students")
            .select("id, department, status, section, class_name, fee_discount"),
        );
        if (!withDiscount.error) return withDiscount;
        // SQL 079 نہ چلی ہو تو رعایت کے بغیر لے لیں
        return fetchAllRows(() =>
          supabase
            .from("students")
            .select("id, department, status, section, class_name"),
        );
      })(),
      fetchAllRows(() => supabase.from("teachers").select("status, section")),
      fetchAllRows(() => supabase.from("staff").select("status, section")),
      fetchAllRows(() =>
        supabase
          .from("student_attendance")
          .select("status, students(section)")
          .eq("date", today),
      ),
      fetchAllRows(() =>
        supabase
          .from("teacher_attendance")
          .select("status, teachers(section)")
          .eq("date", today),
      ),
      fetchAllRows(() =>
        supabase
          .from("exams")
          .select("id, name, exam_date, section")
          .order("exam_date", { ascending: false }),
      ),
      fetchAllRows(() =>
        supabase
          .from("exam_results")
          .select("exam_id, student_id, students(section)"),
      ),
      fetchAllRows(() =>
        supabase
          .from("fee_payments")
          .select("amount, student_id, students(section)")
          .eq("fee_month", month)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("donations")
          .select("amount, section")
          .gte("donation_date", monthStart)
          .lt("donation_date", monthEnd)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("expenses")
          .select("amount, section")
          .gte("expense_date", monthStart)
          .lt("expense_date", monthEnd)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("zakat_records")
          .select("kind, amount, section")
          .gte("record_date", monthStart)
          .lt("record_date", monthEnd)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("ushr_records")
          .select("kind, amount, section")
          .gte("record_date", monthStart)
          .lt("record_date", monthEnd)
          .eq("status", "active"),
      ),
      fetchAllRows(() => supabase.from("notices").select("status")),
      fetchAllRows(() =>
        supabase.from("documents").select("status, expiry_date"),
      ),
      fetchAllRows(() =>
        supabase
          .from("fee_schedule")
          .select("department, class_name, amount")
          .eq("status", "active"),
      ),
    ]);
    const inSection = (section: string | null | undefined) =>
      effectiveSections.has((section ?? "banat") as SectionId);
    const students = ((studentsData ?? []) as {
      id: string;
      department: DepartmentId;
      status: string;
      section: string;
      class_name: string | null;
      fee_discount?: number | null;
    }[]).filter((s) => inSection(s.section));
    const teachers = ((teachersData ?? []) as {
      status: string;
      section: string;
    }[]).filter((t) => inSection(t.section));
    const staff = ((staffData ?? []) as {
      status: string;
      section: string;
    }[]).filter((m) => inSection(m.section));
    const attStudents = ((attStudentsData ?? []) as unknown as {
      status: string;
      students: { section: string } | null;
    }[]).filter((r) => inSection(r.students?.section));
    const attTeachers = ((attTeachersData ?? []) as unknown as {
      status: string;
      teachers: { section: string } | null;
    }[]).filter((r) => inSection(r.teachers?.section));
    const exams = ((examsData ?? []) as {
      id: string;
      name: string;
      exam_date: string;
      section: string;
    }[]).filter((e) => inSection(e.section));
    const results = ((resultsData ?? []) as unknown as {
      exam_id: string;
      student_id: string;
      students: { section: string } | null;
    }[]).filter((r) => inSection(r.students?.section));
    const fees = ((feesData ?? []) as unknown as {
      amount: number;
      student_id: string;
      students: { section: string } | null;
    }[]).filter((f) => inSection(f.students?.section));
    const donations = ((donationsData ?? []) as {
      amount: number;
      section: string;
    }[]).filter((d) => inSection(d.section));
    const expenses = ((expensesData ?? []) as {
      amount: number;
      section: string;
    }[]).filter((e) => inSection(e.section));
    const zakat = ((zakatData ?? []) as {
      kind: string;
      amount: number;
      section: string;
    }[]).filter((r) => inSection(r.section));
    const ushr = ((ushrData ?? []) as {
      kind: string;
      amount: number;
      section: string;
    }[]).filter((r) => inSection(r.section));
    tableMissing = [
      studentsError,
      teachersError,
      staffError,
      attStudentsError,
      attTeachersError,
      examsError,
      resultsError,
      feesError,
      todayFeesError,
      donationsError,
      expensesError,
      zakatError,
      ushrError,
      noticesError,
      documentsError,
      newAdmissionsError,
    ].some((e) => (e as { code?: string } | null)?.code === "42P01");
    summary = legacyReportsSummary({
      students,
      teachers,
      staff,
      attStudents,
      attTeachers,
      exams,
      results,
      notices: (noticesData ?? []) as { status: string }[],
      documents: (documentsData ?? []) as {
        status: string;
        expiry_date: string | null;
      }[],
      schedule: (scheduleData ?? []) as FeeScheduleEntry[],
      paidStudentIds: new Set(fees.map((f) => f.student_id)),
      today,
      departmentOrder: DEPARTMENT_IDS,
    });
    finance = legacyFinanceReport({
      fees,
      donations,
      zakat,
      ushr,
      expenses,
      voidedNumbers: [],
    });
  }

  // آج کا خلاصہ (14-12-2026)
  const todayCollection = todayFees.reduce(
    (sum, f) => sum + Number(f.amount),
    0,
  );
  const todayFeesMessage = [
    `السلام علیکم ورحمة الله وبركاته!`,
    `${madrasaName} — آج وصول ہوئی فیس (${formatDate(today)}):`,
    ``,
    ...todayFees.map(
      (f, i) =>
        `${i + 1}. ${f.students?.name ?? ""}${f.students?.class_name ? ` (${f.students.class_name})` : ""} — ${money(Number(f.amount))}${f.receipt_number ? ` — ${f.receipt_number}` : ""}`,
    ),
    ``,
    `کل مجموعہ: ${money(todayCollection)}`,
  ].join("\n");
  const monthFeesTotal = finance.feesTotal;
  const arrearsCount = summary.arrearsCount;
  // شعبہ وار طلبہ خلاصہ (15-12-2026)
  const strength = summary.strength;
  const strengthMessage = [
    `السلام علیکم ورحمة الله وبركاته!`,
    `${madrasaName} — شعبہ وار طلبہ کا خلاصہ (${formatDate(today)}):`,
    ``,
    ...strength.departments.flatMap((d) => [
      `${t(lang, `dept.${d.department}`)}: ${d.total} (بنین ${d.banin}، بنات ${d.banat})`,
      ...d.rows.map(
        (r) => `  ${r.className}: ${r.total} (بنین ${r.banin}، بنات ${r.banat})`,
      ),
    ]),
    ``,
    `کل طلبہ: ${strength.total} (بنین ${strength.banin}، بنات ${strength.banat})`,
  ].join("\n");
  const newAdmissionsMessage = [
    `السلام علیکم ورحمة الله وبركاته!`,
    `${madrasaName} — نئے داخلے (${formatMonthUrdu(admissionsMonth)}):`,
    ``,
    ...newAdmissions.map(
      (s, i) =>
        `${i + 1}. ${s.name}${s.father_name ? ` ولد ${s.father_name}` : ""} — ${t(lang, `dept.${s.department}`)}${s.class_name ? `، ${s.class_name}` : ""} — ${formatDateDMY(s.admission_date)}`,
    ),
    ``,
    `کل نئے داخلے: ${newAdmissions.length}`,
  ].join("\n");
  const summaryMessage = [
    `السلام علیکم ورحمة الله وبركاته!`,
    `${madrasaName} — آج کا خلاصہ (${formatDate(today)}):`,
    ``,
    `طلبہ حاضر: ${summary.attStudents.present}، غائب: ${summary.attStudents.absent}، رخصت: ${summary.attStudents.leave}، مریض: ${summary.attStudents.sick}`,
    `آج کی فیس وصولی: ${money(todayCollection)}`,
    `اس مہینے کی فیس: ${money(monthFeesTotal)}`,
    `بقایا والے طلبہ: ${arrearsCount}`,
  ].join("\n");

  const feesTotal = finance.feesTotal;
  const donationsTotal = finance.donationsTotal;
  const expensesTotal = finance.expensesTotal;
  // وکالت کا اصول: زکوٰۃ اور عشر آمدنی میں گنے جاتے ہیں، صرف وصولی
  const zakatReceived = finance.zakatReceived;
  const ushrReceived = finance.ushrReceived;
  const incomeTotal =
    feesTotal + donationsTotal + zakatReceived + ushrReceived;
  const balance = incomeTotal - expensesTotal;
  const expiredDocs = summary.documentsExpired;
  const exams = summary.exams;

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/reports-hub" />
          <h2>{t(lang, "hub.reports")}</h2>
          <PrintButton lang={lang} />
        </div>
        <div className="print-only print-box">
          <h2>{madrasaName}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {t(lang, "hub.reports")} — {formatMonthUrdu(month)}
            {section !== "all"
              ? ` — ${t(lang, "section." + section)}`
              : ""}
          </p>
        </div>

        <AutoFilterForm className="att-controls no-print">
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
                  {t(lang, s === "banin" ? "section.banin" : "section.banat")}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">
              {t(lang, "reports.new_admissions_month")}
            </span>
            <input
              className="field-input"
              type="month"
              name="admissions_month"
              defaultValue={admissionsMonth}
            />
          </label>
        </AutoFilterForm>

        <p className="sub">{t(lang, "reports.note")}</p>

        {tableMissing ? (
          <p className="empty-state">{t(lang, "reports.table_missing")}</p>
        ) : (
          <>
            <p className="sub">
              {t(lang, "reports.today_line", {
                date: formatDate(today),
                month: formatMonthUrdu(month),
              })}
            </p>

            <h3 className="form-section-title">
              {t(lang, "reports.today_summary")}
            </h3>
            <div className="detail-rows">
              <div className="row">
                <span>
                  {t(lang, "reports.students")} —{" "}
                  {t(lang, "att.status.present")} /{" "}
                  {t(lang, "att.status.absent")} /{" "}
                  {t(lang, "att.status.leave")} /{" "}
                  {t(lang, "att.status.sick")}
                </span>
                <strong>
                  {summary.attStudents.present} /{" "}
                  {summary.attStudents.absent} /{" "}
                  {summary.attStudents.leave} /{" "}
                  {summary.attStudents.sick}
                </strong>
              </div>
              <div className="row">
                <span>{t(lang, "reports.today_collection")}</span>
                <strong>{money(todayCollection)}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "reports.month_fees")}</span>
                <strong>{money(monthFeesTotal)}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "reports.arrears_students")}</span>
                <strong>{arrearsCount}</strong>
              </div>
            </div>
            <div className="form-actions no-print">
              <a
                className="btn-whatsapp"
                href={whatsappShareLink(summaryMessage)}
                target="_blank"
                rel="noreferrer"
              >
                {t(lang, "schedule.whatsapp_send")}
              </a>
            </div>

            <h3 className="form-section-title">
              {t(lang, "reports.today_fees_list")}
            </h3>
            {todayFees.length === 0 ? (
              <p className="empty-state">
                {t(lang, "reports.today_fees_empty")}
              </p>
            ) : (
              <>
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{t(lang, "col.student")}</th>
                        <th>{t(lang, "col.class")}</th>
                        <th>{t(lang, "col.receipt")}</th>
                        <th>{t(lang, "col.amount")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {todayFees.map((f) => (
                        <tr key={f.id}>
                          <td>{f.students?.name ?? "—"}</td>
                          <td>{f.students?.class_name ?? "—"}</td>
                          <td>{f.receipt_number ?? "—"}</td>
                          <td>{money(Number(f.amount))}</td>
                        </tr>
                      ))}
                      <tr>
                        <td colSpan={3}>
                          <strong>{t(lang, "reports.today_fees_total")}</strong>
                        </td>
                        <td>
                          <strong>{money(todayCollection)}</strong>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="form-actions no-print">
                  <a
                    className="btn-whatsapp"
                    href={whatsappShareLink(todayFeesMessage)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t(lang, "schedule.whatsapp_send")}
                  </a>
                </div>
              </>
            )}

            <h3 className="form-section-title">
              {t(lang, "reports.students")}
            </h3>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "reports.total_active_students")}</span>
                <strong>{summary.studentsActive}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "reports.withdrawn_students")}</span>
                <strong>{summary.studentsWithdrawn}</strong>
              </div>
              {DEPARTMENT_IDS.map(
                (dept) => (
                  <div className="row" key={dept}>
                    <span>
                      {t(lang, `dept.${dept}`)} (
                      {t(lang, "student.status.active_m")})
                    </span>
                    <strong>
                      {summary.activeByDepartment.get(dept) ?? 0}
                    </strong>
                  </div>
                ),
              )}
            </div>
            <h3 className="form-section-title">
              {t(lang, "reports.strength_title")}
            </h3>
            {strength.total === 0 ? (
              <p className="empty-state">
                {t(lang, "reports.strength_empty")}
              </p>
            ) : (
              <>
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{t(lang, "col.dept")}</th>
                        <th>{t(lang, "col.class")}</th>
                        <th>{t(lang, "section.banin")}</th>
                        <th>{t(lang, "section.banat")}</th>
                        <th>{t(lang, "reports.strength_count")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {strength.departments.flatMap((d) => [
                        ...d.rows.map((r) => (
                          <tr key={`${d.department}-${r.className}`}>
                            <td>{t(lang, `dept.${d.department}`)}</td>
                            <td>{r.className}</td>
                            <td>{r.banin}</td>
                            <td>{r.banat}</td>
                            <td>{r.total}</td>
                          </tr>
                        )),
                        <tr key={`${d.department}-total`}>
                          <td colSpan={2}>
                            <strong>
                              {t(lang, `dept.${d.department}`)} —{" "}
                              {t(lang, "reports.strength_dept_total")}
                            </strong>
                          </td>
                          <td>
                            <strong>{d.banin}</strong>
                          </td>
                          <td>
                            <strong>{d.banat}</strong>
                          </td>
                          <td>
                            <strong>{d.total}</strong>
                          </td>
                        </tr>,
                      ])}
                      <tr>
                        <td colSpan={2}>
                          <strong>
                            {t(lang, "reports.strength_grand_total")}
                          </strong>
                        </td>
                        <td>
                          <strong>{strength.banin}</strong>
                        </td>
                        <td>
                          <strong>{strength.banat}</strong>
                        </td>
                        <td>
                          <strong>{strength.total}</strong>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="form-actions no-print">
                  <a
                    className="btn-whatsapp"
                    href={whatsappShareLink(strengthMessage)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t(lang, "schedule.whatsapp_send")}
                  </a>
                </div>
              </>
            )}
            <h3 className="form-section-title">
              {t(lang, "reports.new_admissions_title")} —{" "}
              {formatMonthUrdu(admissionsMonth)}
            </h3>
            {newAdmissions.length === 0 ? (
              <p className="empty-state">
                {t(lang, "reports.new_admissions_empty")}
              </p>
            ) : (
              <>
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{t(lang, "col.reg")}</th>
                        <th>{t(lang, "col.student")}</th>
                        <th>{t(lang, "col.father")}</th>
                        <th>{t(lang, "col.dept")}</th>
                        <th>{t(lang, "col.class")}</th>
                        <th>{t(lang, "col.admission_date")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {newAdmissions.map((s) => (
                        <tr key={s.id}>
                          <td>{s.registration_number ?? "—"}</td>
                          <td>{s.name}</td>
                          <td>{s.father_name ?? "—"}</td>
                          <td>
                            {t(lang, `dept.${s.department}`)} —{" "}
                            {t(
                              lang,
                              (s.section ?? "banat") === "banin"
                                ? "section.banin"
                                : "section.banat",
                            )}
                          </td>
                          <td>{s.class_name ?? "—"}</td>
                          <td>{formatDateDMY(s.admission_date)}</td>
                        </tr>
                      ))}
                      <tr>
                        <td colSpan={5}>
                          <strong>
                            {t(lang, "reports.new_admissions_total")}
                          </strong>
                        </td>
                        <td>
                          <strong>{newAdmissions.length}</strong>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="form-actions no-print">
                  <a
                    className="btn-whatsapp"
                    href={whatsappShareLink(newAdmissionsMessage)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t(lang, "schedule.whatsapp_send")}
                  </a>
                </div>
              </>
            )}
            <div className="form-actions no-print">
              <Link className="btn-ghost" href="/departments/reports/year">
                {t(lang, "year_report.link")}
              </Link>
            </div>

            <h3 className="form-section-title">
              {t(lang, "reports.teachers_staff")}
            </h3>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "reports.total_active_teachers")}</span>
                <strong>{summary.teachersActive}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "reports.total_active_staff")}</span>
                <strong>{summary.staffActive}</strong>
              </div>
            </div>

            <h3 className="form-section-title">
              {t(lang, "reports.today_attendance")}
            </h3>
            <div className="detail-rows">
              <div className="row">
                <span>
                  {t(lang, "reports.students")} —{" "}
                  {t(lang, "att.status.present")}
                </span>
                <strong>{summary.attStudents.present}</strong>
              </div>
              <div className="row">
                <span>
                  {t(lang, "reports.students")} —{" "}
                  {t(lang, "att.status.absent")}
                </span>
                <strong>{summary.attStudents.absent}</strong>
              </div>
              <div className="row">
                <span>
                  {t(lang, "reports.students")} —{" "}
                  {t(lang, "att.status.leave")}
                </span>
                <strong>{summary.attStudents.leave}</strong>
              </div>
              <div className="row">
                <span>
                  {t(lang, "reports.students")} —{" "}
                  {t(lang, "att.status.sick")}
                </span>
                <strong>{summary.attStudents.sick}</strong>
              </div>
              <div className="row">
                <span>
                  {t(lang, "reports.teachers")} —{" "}
                  {t(lang, "att.status.present")}
                </span>
                <strong>{summary.attTeachers.present}</strong>
              </div>
              <div className="row">
                <span>
                  {t(lang, "reports.teachers")} —{" "}
                  {t(lang, "att.status.absent")}
                </span>
                <strong>{summary.attTeachers.absent}</strong>
              </div>
            </div>
            <div className="form-actions no-print">
              <Link className="btn-ghost" href="/departments/att-students/report">
                {t(lang, "att.report.link")}
              </Link>
            </div>

            <h3 className="form-section-title">
              {t(lang, "reports.exams")}
            </h3>
            {exams.length === 0 ? (
              <p className="empty-state">{t(lang, "reports.no_exams")}</p>
            ) : (
              <div className="detail-rows">
                {exams.map((exam) => (
                  <div className="row" key={exam.id}>
                    <span>
                      {exam.name} — {formatDate(exam.exam_date)}
                    </span>
                    <strong>
                      {exam.participants}{" "}
                      {t(lang, "reports.participants")}
                    </strong>
                  </div>
                ))}
              </div>
            )}

            <h3 className="form-section-title">
              {t(lang, "reports.month_summary", {
                month: formatMonthUrdu(month),
              })}
            </h3>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "finreports.fees")}</span>
                <strong>{money(feesTotal)}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "finreports.donations")}</span>
                <strong>{money(donationsTotal)}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.zakat")}</span>
                <strong>{money(zakatReceived)}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.ushr")}</span>
                <strong>{money(ushrReceived)}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "finreports.total_income")}</span>
                <strong>{money(incomeTotal)}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "finreports.expenses")}</span>
                <strong>{money(expensesTotal)}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "finreports.balance")}</span>
                <strong>{money(balance)}</strong>
              </div>
            </div>

            <h3 className="form-section-title">
              {t(lang, "reports.notices_docs")}
            </h3>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "reports.active_notices")}</span>
                <strong>{summary.noticesActive}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "reports.total_documents")}</span>
                <strong>{summary.documentsTotal}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "reports.expired_documents")}</span>
                <strong>{expiredDocs}</strong>
              </div>
            </div>

            <div className="form-actions no-print">
              <Link className="btn-ghost" href="/departments/fin-reports">
                {t(lang, "finreports.title")}
              </Link>
              <Link className="btn-ghost" href="/departments/monthly">
                {t(lang, "hub.reports_page.monthly_title")}
              </Link>
              <Link className="btn-ghost" href="/departments/yearly">
                {t(lang, "hub.reports_page.yearly_title")}
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
