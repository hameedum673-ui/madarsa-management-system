/**
 * مرحلہ 4 — طلبہ کی فہرست (سرور صفحہ)
 * صرف اپنے مدرسے کی طالبات نظر آتی ہیں — RLS پالیسی یہ یقین دلاتی ہے۔
 * میز ابھی نہ بنی ہو (migration 002 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import { createClient } from "@/lib/supabase/server";
import { parsePage, pageRange, pageCount } from "@/lib/pagination";
import Pagination from "@/components/Pagination";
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
import { getAllAcademicYears, type AcademicYear } from "@/lib/academicYears";
import { getStudentPhotoUrl } from "@/lib/photos";
import { isAppAdmin, isMadrasaOwner } from "@/lib/approval";
import { getMyLanguage } from "@/lib/language";
import { studentStatusLabel, t } from "@/i18n/dictionary";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";
import { normalizeDigits } from "@/lib/parseNumber";
import { parseStudentsYearPage } from "@/lib/listTotals";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; section?: string; department?: string; class?: string; year?: string; page?: string }>;
}) {
  const sp = await searchParams;
  // مرحلہ 34 — تلاش: نام، والد کا نام، یا رجسٹریشن نمبر سے
  const q = (sp.q ?? "").trim();
  // تلاش کا لفظ صاف کریں تاکہ ڈیٹا بیس کی تلاش نہ ٹوٹے (%, _ اور , ہٹا دیں)
  const safeQ = normalizeDigits(q).replace(/[%_,\\]/g, " ").replace(/\s+/g, " ").trim();
  // مرحلہ 51 — شعبے کا فلٹر (پہلے سے "سب")
  const supabase = await createClient();
  const langP = getMyLanguage();
  // رفتار: اجازت، شعبے، جماعتیں اور زبان ایک ساتھ
  // CSV درآمد کا بٹن صرف مالک / ایڈمن کو دکھے
  const [admin, owner, allowedSections, classes, lang] = await Promise.all([
    isAppAdmin(supabase),
    isMadrasaOwner(supabase),
    // مرحلہ 54 — اجازت والے شعبے (بنین / بنات)
    getMyAllowedSections(supabase),
    getActiveClasses(supabase),
    langP,
  ]);
  const canImport = admin || owner;
  const rawSection = sp.section ?? "all";
  const section: SectionId | "all" =
    (SECTION_IDS as string[]).includes(rawSection) &&
    allowedSections.has(rawSection as SectionId)
      ? (rawSection as SectionId)
      : "all";
  // شعبہ جات کا فلٹر (پہلے سے "سب")
  const rawDepartment = sp.department ?? "all";
  const department: DepartmentId | "all" =
    (DEPARTMENT_IDS as string[]).includes(rawDepartment)
      ? (rawDepartment as DepartmentId)
      : "all";
  // جماعت وار فہرست — جماعت کا فلٹر (فعال جماعتوں سے جانچ، ورنہ "سب")
  const rawClass = (sp.class ?? "all").trim();
  const className: string | "all" =
    rawClass !== "all" && classes.some((c) => c.name === rawClass)
      ? rawClass
      : "all";

  // مرحلہ 58 — صفحہ بندی (ہر صفحے پر 20 ریکارڈ)
  const page = parsePage(sp.page);
  const { from, to } = pageRange(page);

  // سال کا فلٹر — صرف اپنے مدرسے کے سال (موجودہ پہلے، پھر پرانے)؛
  // غلط یا دوسرے مدرسے کا سال ہو تو "سب" مانا جاتا ہے — صفحہ نہیں ٹوٹتا
  let years: AcademicYear[] = [];
  let yearId: string | "all" = "all";
  let madrasaId: string | null = null;
  try {
    const mine = await getMyMadrasa(supabase);
    if (mine) {
      madrasaId = mine.madrasaId;
      years = await getAllAcademicYears(supabase, mine.madrasaId);
      const found = years.find((y) => y.id === (sp.year ?? "all").trim());
      if (found) yearId = found.id;
    }
  } catch {
    years = [];
    yearId = "all";
    madrasaId = null;
  }

  let students: Student[] = [];
  let count: number | null = null;
  let error: unknown = null;
  // سال چنا ہو تو جماعت کا کالم اس سال کی جماعت دکھاتا ہے
  const yearClassById = new Map<string, string | null>();

  // رفتار (086): سال والا صفحہ RPC سے — صرف ایک صفحے کی قطاریں + گنتی۔
  // نہ چلے تو نیچے پرانا رستہ (سارے اندراج + شناختوں کی فہرست) چلے گا۔
  let yearRpcDone = false;
  if (yearId !== "all" && madrasaId) {
    const rpc = await supabase.rpc("get_students_year_page", {
      p_year_id: yearId,
      p_section: section === "all" ? null : section,
      p_department: department === "all" ? null : department,
      p_class: className === "all" ? null : className,
      p_allowed_section:
        allowedSections.size < 2
          ? ([...allowedSections][0] ?? "__none__")
          : null,
      p_search: safeQ || null,
      p_limit: to - from + 1,
      p_offset: from,
    });
    const parsed = rpc.error ? null : parseStudentsYearPage(rpc.data);
    if (parsed) {
      yearRpcDone = true;
      students = parsed.rows as unknown as Student[];
      count = parsed.count;
      for (const r of parsed.rows) {
        yearClassById.set(
          r.id as string,
          (r.year_class as string | null) ?? null,
        );
      }
    }
  }

  if (yearRpcDone) {
    // RPC سے آ گیا — نیچے والا پرانا رستہ نہیں چلے گا
  } else if (yearId !== "all" && madrasaId) {
    // اس سال کی قطاریں — شعبہ/حصہ/جماعت اس سال کے ریکارڈ سے
    let enrQuery = supabase
      .from("enrollments")
      .select("student_id, class_name, section, department")
      .eq("madrasa_id", madrasaId)
      .eq("academic_year_id", yearId);
    if (section !== "all") enrQuery = enrQuery.eq("section", section);
    if (department !== "all") enrQuery = enrQuery.eq("department", department);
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
      const rows = (enrData ?? []) as {
        student_id: string;
        class_name: string | null;
      }[];
      for (const r of rows) yearClassById.set(r.student_id, r.class_name);
      const ids = rows.map((r) => r.student_id);
      if (ids.length === 0) {
        students = [];
        count = 0;
      } else {
        let sq = supabase
          .from("students")
          .select("id, registration_number, name, father_name, department, section, class_name, admission_type, admission_date, status, photo_path", { count: "exact" })
          .in("id", ids)
          .order("created_at", { ascending: false });
        if (safeQ) {
          sq = sq.or(
            `name.ilike.%${safeQ}%,father_name.ilike.%${safeQ}%,registration_number.ilike.%${safeQ}%`,
          );
        }
        sq = sq.range(from, to);
        const res = await sq;
        students = (res.data ?? []) as Student[];
        error = res.error;
        count = res.count;
      }
    }
  } else {
    // "سب" — آج کا طریقہ ویسا ہی
    let query = supabase
      .from("students")
      .select("id, registration_number, name, father_name, department, section, class_name, admission_type, admission_date, status, photo_path", { count: "exact" })
      .order("created_at", { ascending: false });
    if (safeQ) {
      query = query.or(
        `name.ilike.%${safeQ}%,father_name.ilike.%${safeQ}%,registration_number.ilike.%${safeQ}%`,
      );
    }
    if (section !== "all") query = query.eq("section", section);
    if (department !== "all") query = query.eq("department", department);
    if (className !== "all") query = query.eq("class_name", className);
    if (allowedSections.size < 2)
      query = query.eq("section", [...allowedSections][0] ?? "__none__");
    query = query.range(from, to);
    const res = await query;
    students = (res.data ?? []) as Student[];
    error = res.error;
    count = res.count;
  }

  const pages = pageCount(count);
  // تصویر والی طالبات کے دستخط شدہ لنک (ایک ساتھ — فہرست میں چھوٹی تصویر)
  const photoUrls = new Map<string, string>();
  {
    const entries = await Promise.all(
      students
        .filter((s) => s.photo_path)
        .map(async (s) => {
          const url = await getStudentPhotoUrl(supabase, s.photo_path);
          return [s.id, url] as const;
        }),
    );
    for (const [id, url] of entries) if (url) photoUrls.set(id, url);
  }
  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/admissions-students" />
          <h2>{t(lang, "module.students")}</h2>
          <span className="page-count">
            {q
              ? t(lang, "students.count_search", {
                  n: urduNumber((count ?? 0)),
                })
              : t(lang, "students.count_total", {
                  n: urduNumber((count ?? 0)),
                })}
          </span>
          <span className="spacer" />
          {canImport ? (
            <Link className="btn-ghost" href="/departments/students/import">
              {t(lang, "student.import.link")}
            </Link>
          ) : null}
          <Link className="btn-primary" href="/departments/students/new">
            {t(lang, "students.add")}
          </Link>
        </div>

        <AutoFilterForm action="/departments/students" className="att-controls">
          <label className="field">
            <span className="field-label">{t(lang, "students.search_label")}</span>
            <input
              className="field-input"
              type="search"
              name="q"
              defaultValue={q}
              placeholder={t(lang, "students.search_placeholder")}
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
          {/* جماعت وار فہرست — یہ بٹن فارم کی موجودہ قدریں پرنٹ والے صفحے پر بھیجتا ہے */}
          <button
            className="btn-ghost"
            type="submit"
            formAction="/departments/students/print"
          >
            {t(lang, "students.print_roster")}
          </button>
          {q ? (
            <Link className="btn-ghost" href="/departments/students">
              {t(lang, "students.show_all")}
            </Link>
          ) : null}
        </AutoFilterForm>
        <p className="sub">{t(lang, "students.hint")}</p>

        {tableMissing ? (
          <p className="empty-state">{t(lang, "students.table_missing")}</p>
        ) : error ? (
          <p className="empty-state">{t(lang, "common.list_error")}</p>
        ) : students.length === 0 ? (
          <p className="empty-state">
            {q ? t(lang, "students.empty_search") : t(lang, "students.empty")}
          </p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "student.photo.col")}</th>
                  <th>{t(lang, "col.reg")}</th>
                  <th>{t(lang, "col.name")}</th>
                  <th>{t(lang, "col.father")}</th>
                  <th>{t(lang, "col.dept")}</th>
                  <th>{t(lang, "col.section")}</th>
                  <th>{t(lang, "col.class")}</th>
                  <th>{t(lang, "col.type")}</th>
                  <th>{t(lang, "col.admission_date")}</th>
                  <th>{t(lang, "col.status")}</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id}>
                    <td>
                      {photoUrls.get(s.id) ? (
                        <span className="avatar">
                          <img src={photoUrls.get(s.id)!} alt="" />
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <Link href={`/departments/students/${s.id}`}>
                        {s.registration_number}
                      </Link>
                    </td>
                    <td>
                      <Link href={`/departments/students/${s.id}`}>
                        {s.name}
                      </Link>
                    </td>
                    <td>{s.father_name}</td>
                    <td>{t(lang, `dept.${s.department}`)}</td>
                    <td>{t(lang, `section.${s.section}`)}</td>
                    <td>
                      {yearId !== "all"
                        ? (yearClassById.get(s.id) ?? "—")
                        : (s.class_name ?? "—")}
                    </td>
                    <td>{t(lang, `admission.type.${s.admission_type}`)}</td>
                    <td>{formatDate(s.admission_date)}</td>
                    <td>
                      <span
                        className={`badge${s.status === "withdrawn" ? " badge-withdrawn" : ""}`}
                      >
                        {studentStatusLabel(lang, s.status, s.section)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination page={page} totalPages={pages} params={sp} lang={lang} />

      </div>
    </div>
  );
}
