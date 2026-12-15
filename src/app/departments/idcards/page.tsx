/**
 * مرحلہ 12 — طلبہ کے شناختی کارڈوں کی فہرست (سرور صفحہ)
 * صرف فعال طلبہ نظر آتی ہیں — خارج شدہ طالبہ کا کارڈ نہیں بنتا۔
 * کارڈ طلبہ کی موجودہ میز سے ہی بنتا ہے، اس لیے کوئی نئی میز نہیں۔
 * میز ابھی نہ بنی ہو (migration 002 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import { getActiveClasses } from "@/lib/classes";
import {
  DEPARTMENT_IDS,
  SECTION_IDS,
  getMyMadrasa,
  type DepartmentId,
  type SectionId,
  type Student,
} from "@/lib/students";
import { getMyLanguage } from "@/lib/language";
import { getAllAcademicYears, type AcademicYear } from "@/lib/academicYears";
import { t } from "@/i18n/dictionary";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function IdCardsPage({
  searchParams,
}: {
  searchParams: Promise<{
    department?: string;
    section?: string;
    class?: string;
    year?: string;
  }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const langP = getMyLanguage();
  // شعبے کی اجازت — ویسے ہی جیسے طلبہ کی فہرست میں
  const [allowedSections, classes] = await Promise.all([
    getMyAllowedSections(supabase),
    getActiveClasses(supabase),
  ]);

  const rawDepartment = params.department ?? "all";
  const department: DepartmentId | "all" = (
    DEPARTMENT_IDS as string[]
  ).includes(rawDepartment)
    ? (rawDepartment as DepartmentId)
    : "all";

  // حصہ (بنین / بنات) — صرف اجازت والے حصے
  const rawSection = params.section ?? "all";
  const section: SectionId | "all" =
    (SECTION_IDS as string[]).includes(rawSection) &&
    allowedSections.has(rawSection as SectionId)
      ? (rawSection as SectionId)
      : "all";

  // جماعت — صرف فعال جماعتیں
  const rawClass = (params.class ?? "all").trim();
  const className: string | "all" =
    rawClass !== "all" && classes.some((c) => c.name === rawClass)
      ? rawClass
      : "all";

  // سال کا فلٹر — صرف اپنے مدرسے کے سال؛ غلط سال ہو تو "سب"
  let years: AcademicYear[] = [];
  let yearId: string | "all" = "all";
  let madrasaId: string | null = null;
  try {
    const mine0 = await getMyMadrasa(supabase);
    if (mine0) {
      madrasaId = mine0.madrasaId;
      years = await getAllAcademicYears(supabase, mine0.madrasaId);
      const found = years.find((y) => y.id === (params.year ?? "all").trim());
      if (found) yearId = found.id;
    }
  } catch {
    years = [];
    yearId = "all";
    madrasaId = null;
  }

  // صرف فعال طلبہ، داخلہ نمبر کے حساب سے — سال چنا ہو تو اس سال کے داخلے سے
  let students: Student[] = [];
  let error: unknown = null;
  if (yearId !== "all" && madrasaId) {
    let enrQuery = supabase
      .from("enrollments")
      .select("student_id, class_name, section, department")
      .eq("madrasa_id", madrasaId)
      .eq("academic_year_id", yearId);
    if (section !== "all") enrQuery = enrQuery.eq("section", section);
    if (department !== "all")
      enrQuery = enrQuery.eq("department", department);
    if (className !== "all") enrQuery = enrQuery.eq("class_name", className);
    if (allowedSections.size < 2)
      enrQuery = enrQuery.eq(
        "section",
        [...allowedSections][0] ?? "__none__",
      );
    const { data: enrData, error: enrError } = await enrQuery;
    if (enrError) {
      error = enrError;
    } else {
      const ids = ((enrData ?? []) as { student_id: string }[]).map(
        (r) => r.student_id,
      );
      if (ids.length === 0) {
        students = [];
      } else {
        const res = await supabase
          .from("students")
          .select("*")
          .eq("status", "active")
          .in("id", ids)
          .order("registration_number", { ascending: true });
        students = (res.data ?? []) as Student[];
        error = res.error;
      }
    }
  } else {
    let query = supabase
      .from("students")
      .select("*")
      .eq("status", "active")
      .order("registration_number", { ascending: true });
    if (section !== "all") query = query.eq("section", section);
    if (department !== "all") query = query.eq("department", department);
    if (className !== "all") query = query.eq("class_name", className);
    if (allowedSections.size < 2)
      query = query.eq("section", [...allowedSections][0] ?? "__none__");
    const res = await query;
    students = (res.data ?? []) as Student[];
    error = res.error;
  }

  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";
  const lang = await langP;

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/students-idcards" />
          <h2>{t(lang, "module.idcards")}</h2>
          <span className="page-count">
            {t(lang, "idcards.count_active", {
              n: urduNumber(students.length),
            })}
          </span>
        </div>

        <p className="form-note">{t(lang, "idcards.note")}</p>

        <AutoFilterForm className="att-controls">
          <label className="field">
            <span className="field-label">{t(lang, "students.year_filter")}</span>
            <select
              className="field-input"
              name="year"
              defaultValue={yearId}
            >
              <option value="all">{t(lang, "students.year_all")}</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label}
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
              {SECTION_IDS.filter((s) =>
                allowedSections.has(s as SectionId),
              ).map((s) => (
                <option key={s} value={s}>
                  {t(lang, `section.${s}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">{t(lang, "idcards.filter_dept")}</span>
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
            <span className="field-label">{t(lang, "col.class")}</span>
            <select
              className="field-input"
              name="class"
              defaultValue={className}
            >
              <option value="all">{t(lang, "common.all")}</option>
              {classes.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </AutoFilterForm>

        {students.length > 0 ? (
          <div className="form-actions">
            <Link
              className="btn-primary"
              href={`/departments/idcards/batch?year=${yearId}&section=${section}&department=${department}&class=${encodeURIComponent(className)}`}
            >
              {t(lang, "idcards.batch")}
            </Link>
          </div>
        ) : null}

        {tableMissing ? (
          <p className="empty-state">{t(lang, "students.table_missing")}</p>
        ) : error ? (
          <p className="empty-state">{t(lang, "common.list_error")}</p>
        ) : students.length === 0 ? (
          <p className="empty-state">{t(lang, "idcards.empty")}</p>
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
                  <th>{t(lang, "col.admission_date")}</th>
                  <th>{t(lang, "idcards.col.card")}</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link href={`/departments/idcards/${s.id}`}>
                        {s.registration_number}
                      </Link>
                    </td>
                    <td>
                      <Link href={`/departments/idcards/${s.id}`}>
                        {s.name}
                      </Link>
                    </td>
                    <td>{s.father_name}</td>
                    <td>{t(lang, `dept.${s.department}`)}</td>
                    <td>{s.class_name ?? "—"}</td>
                    <td>{formatDate(s.admission_date)}</td>
                    <td>
                      <Link href={`/departments/idcards/${s.id}`}>
                        {t(lang, "idcards.view_card")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      </div>
    </div>
  );
}
