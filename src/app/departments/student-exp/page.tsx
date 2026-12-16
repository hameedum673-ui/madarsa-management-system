/**
 * مرحلہ 22 — طلبہ کے اخراجات کی فہرست (سرور صفحہ)
 * صرف اپنے مدرسے کا ریکارڈ نظر آتا ہے — RLS پالیسی یہ یقین دلاتی ہے۔
 * کل اخراجات صرف فعال اندراجات کے ہیں — منسوخ اندراج اس میں نہیں گنا جاتا۔
 * پہلے طالبہ چنیں، پھر «دکھائیں» دبائیں — «دکھائیں» صرف چنی ہوئی طالبہ کا
 * خرچ دکھاتا ہے، «سب» چنی ہو تو فہرست وہی رہتی ہے۔
 * میز ابھی نہ بنی ہو (migration 016 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { parseListTotal } from "@/lib/listTotals";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { parsePage, pageRange, pageCount } from "@/lib/pagination";
import Pagination from "@/components/Pagination";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  SECTION_IDS,
  type SectionId,
  type Student,
} from "@/lib/students";
import {
  type StudentExpense,
} from "@/lib/studentExpenses";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function StudentExpPage({
  searchParams,
}: {
  searchParams: Promise<{ student?: string; section?: string; page?: string }>;
}) {
  const params = await searchParams;
  const selectedStudent = params.student ?? "all";
  // مرحلہ 52 — شعبے کا فلٹر (پہلے سے "سب")
  const supabase = await createClient();
  const lang = await getMyLanguage();
  // مرحلہ 54 — اجازت والے شعبے (بنین / بنات)
  const allowedSections = await getMyAllowedSections(supabase);
  const rawSection = params.section ?? "all";
  const section: SectionId | "all" =
    (SECTION_IDS as string[]).includes(rawSection) &&
    allowedSections.has(rawSection as SectionId)
      ? (rawSection as SectionId)
      : "all";


  // مرحلہ 59 — صفحہ بندی (ہر صفحے پر 20 ریکارڈ)
  const page = parsePage(params.page);
  const { from, to } = pageRange(page);

  // طالب علم چننے کی فہرست — صرف نام والے کالم، ساری قطاریں حصوں میں
  // (پہلے ایک سوال تھا جو 1000 پر رک جاتا تھا)
  const studentsPromise = fetchAllRows(() => {
    let studentsQuery = supabase
      .from("students")
      .select("id, name, father_name")
      .eq("status", "active")
      .order("registration_number", { ascending: true });
    if (allowedSections.size < 2) {
      studentsQuery = studentsQuery.eq(
        "section",
        [...allowedSections][0] ?? "__none__",
      );
    }
    return studentsQuery;
  });

  let query = supabase
    .from("student_expenses")
    .select("id, record_number, category, amount, expense_date, status, students(name, father_name, registration_number, section)", { count: "exact" })
    .order("expense_date", { ascending: false })
    .order("record_number", { ascending: false });
  if (selectedStudent !== "all") {
    query = query.eq("student_id", selectedStudent);
  }
  // مرحلہ 59 — شعبہ اب ڈیٹا بیس میں ہی فلٹر ہوتا ہے (ورنہ صفحہ غلط ہوتا)
  const sectionEq =
    section !== "all" && selectedStudent === "all"
      ? section
      : allowedSections.size < 2
        ? ([...allowedSections][0] ?? "__none__")
        : null;
  if (sectionEq) query = query.eq("students.section", sectionEq);
  query = query.range(from, to);
  // رفتار (086): طلبہ فہرست، ریکارڈ اور کل ایک ساتھ — کل RPC سے ایک عدد
  const [{ data: studentsData }, { data, error, count }, totalRpc] =
    await Promise.all([
      studentsPromise,
      query,
      supabase.rpc("get_list_total", {
        p_kind: "student_exp",
        p_section: sectionEq,
        p_extra: selectedStudent === "all" ? null : selectedStudent,
      }),
    ]);
  const students = (studentsData ?? []) as Student[];

  // مرحلہ 59 — شعبہ اب اوپر ڈیٹا بیس میں ہی فلٹر ہوتا ہے
  const records = (data ?? []) as unknown as StudentExpense[];
  const pages = pageCount(count);
  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";
  // مرحلہ 59 — کل اخراجات — پوری فلٹر شدہ فہرست سے (صرف اس صفحے سے نہیں)
  let totalSpent = totalRpc.error ? null : parseListTotal(totalRpc.data);
  if (totalSpent === null) {
    // پرانا رستہ — SQL 086 نہ چلی ہو تو ساری قطاریں حصوں میں
    const { data: totalData } = await fetchAllRows(() => {
      let totalQuery = supabase
        .from("student_expenses")
        .select("amount, students(section)")
        .eq("status", "active");
      if (selectedStudent !== "all") {
        totalQuery = totalQuery.eq("student_id", selectedStudent);
      }
      if (sectionEq) totalQuery = totalQuery.eq("students.section", sectionEq);
      return totalQuery;
    });
    totalSpent = (totalData ?? []).reduce(
      (sum, r) => sum + ((r as { amount: number }).amount ?? 0),
      0,
    );
  }
  const selectedStudentName =
    students.find((s) => s.id === selectedStudent)?.name ?? "";

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/welfare-expenses" />
          <h2>{t(lang, "studentexp.title")}</h2>
          <span className="page-count">
            {t(lang, "studentexp.total_spent", {
              total: urduNumber(totalSpent),
            })}
          </span>
          <span className="spacer" />
          <Link className="btn-primary" href="/departments/student-exp/new">
            {t(lang, "studentexp.add")}
          </Link>
        </div>

        <AutoFilterForm className="filter-row">
          <label className="field">
            <span className="field-label">{t(lang, "col.student")}</span>
            <select
              className="field-input"
              name="student"
              defaultValue={selectedStudent}
            >
              <option value="all">{t(lang, "common.all")}</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} — {s.father_name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">
              {t(lang, "students.section_filter")}
            </span>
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
        </AutoFilterForm>

        {selectedStudent !== "all" ? (
          <p className="sub">
            {t(lang, "studentexp.selected_student", {
              name: selectedStudentName || "—",
            })}
          </p>
        ) : null}

        {tableMissing ? (
          <p className="empty-state">{t(lang, "studentexp.table_missing")}</p>
        ) : error ? (
          <p className="empty-state">{t(lang, "common.list_error")}</p>
        ) : records.length === 0 ? (
          <p className="empty-state">{t(lang, "studentexp.empty")}</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "welfare.col_record")}</th>
                  <th>{t(lang, "col.student")}</th>
                  <th>{t(lang, "col.section")}</th>
                  <th>{t(lang, "col.type")}</th>
                  <th>{t(lang, "exp.col_amount")}</th>
                  <th>{t(lang, "col.date")}</th>
                  <th>{t(lang, "col.status")}</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/departments/student-exp/${r.id}`}>
                        {r.record_number}
                      </Link>
                    </td>
                    <td>
                      <Link href={`/departments/student-exp/${r.id}`}>
                        {r.students?.name ?? "—"}
                      </Link>
                    </td>
                    <td>
                      {r.students?.section
                        ? t(
                            lang,
                            `section.${r.students.section as SectionId}`,
                          )
                        : "—"}
                    </td>
                    <td>{t(lang, `studentexp.cat.${r.category}`)}</td>
                    <td>{urduNumber(r.amount)}</td>
                    <td>{formatDate(r.expense_date)}</td>
                    <td>
                      <span
                        className={`badge${r.status === "voided" ? " badge-withdrawn" : ""}`}
                      >
                        {t(lang, `fee.status.${r.status}`)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination page={page} totalPages={pages} params={params} lang={lang} />

      </div>
    </div>
  );
}
