/**
 * اساتذہ کی فہرست — پرنٹ والا صفحہ (سرور صفحہ)
 * صرف فعال اساتذہ، بغیر صفحہ بندی کے — تاکہ سارے اساتذہ ایک
 * فہرست میں چھپ سکیں۔ فلٹر وہی جو فہرست والے صفحے پر ہیں۔
 * تنخواہ کبھی پرنٹ میں نہیں آتی — وہ خفیہ معلومات ہے، صرف
 * تنخواہوں والے شعبے (صرف مالک) میں نظر آتی ہے۔
 * پرنٹ میں صرف فہرست آتی ہے (بٹن/مینیو چھپ جاتے ہیں)۔
 * طریقہ طلبہ کی فہرست والے پرنٹ جیسا ہے (students/print)۔
 */
import { Fragment } from "react";
import BackButton from "@/components/BackButton";
import PrintButton from "@/components/PrintButton";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import { sanitizeSearch } from "@/lib/pagination";
import {
  DEPARTMENT_IDS,
  SECTION_IDS,
  getMyMadrasa,
  getMyMadrasaAddress,
  type DepartmentId,
  type SectionId,
} from "@/lib/students";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { getTeacherPhotoUrl } from "@/lib/photos";
import type { Teacher } from "@/lib/teachers";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";
import { normalizeDigits } from "@/lib/parseNumber";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function TeachersPrintPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    section?: string;
    department?: string;
  }>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const lang = await getMyLanguage();
  // شعبے کی اجازت — ویسے ہی جیسے فہرست والے صفحے پر
  const allowedSections = await getMyAllowedSections(supabase);

  // فلٹر وہی جانچ جو فہرست والے صفحے پر ہے
  const q = (sp.q ?? "").trim();
  const safeQ = sanitizeSearch(normalizeDigits(q));
  const rawSection = sp.section ?? "all";
  const section: SectionId | "all" =
    (SECTION_IDS as string[]).includes(rawSection) &&
    allowedSections.has(rawSection as SectionId)
      ? (rawSection as SectionId)
      : "all";
  const rawDepartment = sp.department ?? "all";
  const department: DepartmentId | "all" =
    (DEPARTMENT_IDS as string[]).includes(rawDepartment)
      ? (rawDepartment as DepartmentId)
      : "all";

  // صرف فعال اساتذہ، نام کے حساب سے، بغیر صفحہ بندی کے
  let query = supabase
    .from("teachers")
    .select("*")
    .eq("status", "active")
    .order("name", { ascending: true });
  if (safeQ) {
    query = query.or(
      `name.ilike.%${safeQ}%,father_name.ilike.%${safeQ}%,phone.ilike.%${safeQ}%`,
    );
  }
  if (section !== "all") query = query.eq("section", section);
  if (department !== "all") query = query.eq("department", department);
  if (allowedSections.size < 2)
    query = query.eq("section", [...allowedSections][0] ?? "__none__");
  const { data, error } = await query;
  const teachers = (data ?? []) as Teacher[];

  // تصویر والے اساتذہ کے دستخط شدہ لنک (ایک ساتھ — فہرست والا طریقہ)
  const photoUrls = new Map<string, string>();
  {
    const entries = await Promise.all(
      teachers
        .filter((tr) => tr.photo_path)
        .map(async (tr) => {
          const url = await getTeacherPhotoUrl(supabase, tr.photo_path);
          return [tr.id, url] as const;
        }),
    );
    for (const [id, url] of entries) if (url) photoUrls.set(id, url);
  }

  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";

  // مدرسے کا نام سرنامے کے لیے (تفصیلی صفحوں والا طریقہ)
  let madrasaName = t(lang, "app.name");
  const madrasaAddress = await getMyMadrasaAddress(supabase);
  const mine = await getMyMadrasa(supabase);
  if (mine) {
    const { data: madrasa } = await supabase
      .from("madrasas")
      .select("name")
      .eq("id", mine.madrasaId)
      .single();
    if (madrasa?.name) madrasaName = madrasa.name as string;
  }

  const today = formatDate(new Date().toISOString());
  const total = urduNumber(teachers.length);
  // "سب" کی جگہ فہرست کی اصل قیمتیں — جو صفحے پر واقعی ہیں
  const distinctDept = [...new Set(teachers.map((tc) => tc.department))].sort(
    (a, b) => DEPARTMENT_IDS.indexOf(a) - DEPARTMENT_IDS.indexOf(b),
  );
  const distinctSection = [...new Set(teachers.map((tc) => tc.section))].sort(
    (a, b) => SECTION_IDS.indexOf(a) - SECTION_IDS.indexOf(b),
  );
  const metaLine = [
    `${t(lang, "col.dept")}: ${department !== "all" ? t(lang, `dept.${department}`) : distinctDept.length > 0 ? distinctDept.map((d) => t(lang, `dept.${d}`)).join("، ") : t(lang, "common.all")}`,
    `${t(lang, "col.section")}: ${section !== "all" ? t(lang, `section.${section}`) : distinctSection.length > 0 ? distinctSection.map((s) => t(lang, `section.${s}`)).join("، ") : t(lang, "common.all")}`,
  ].join(" — ");

  // واپسی — وہی فلٹر ساتھ لے کر فہرست والے صفحے پر
  const backParams = new URLSearchParams();
  if (q) backParams.set("q", q);
  if (department !== "all") backParams.set("department", department);
  if (section !== "all") backParams.set("section", section);
  const backHref = backParams.toString()
    ? `/departments/teachers?${backParams.toString()}`
    : "/departments/teachers";

  return (
    <div className="module-view open teachers-roster-print">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href={backHref} />
          <h2>{t(lang, "teachers.roster_title")}</h2>
          <span className="page-count">
            {t(lang, "teachers.count_total", { n: total })}
          </span>
          <span className="spacer" />
          <PrintButton lang={lang} />
        </div>

        {/* پرنٹ والی شیٹ کا سرنامہ (صرف پرنٹ میں دکھتا ہے) */}
        <div className="print-only print-sheet-head">
          <h2>{madrasaName}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {t(lang, "teachers.roster_title")} — {metaLine}
          </p>
          <p>
            {t(lang, "students.roster_date", { date: today })} —{" "}
            {t(lang, "teachers.count_total", { n: total })}
          </p>
        </div>

        <p className="sub no-print">
          {metaLine} — {t(lang, "students.roster_date", { date: today })}
        </p>

        {tableMissing ? (
          <p className="empty-state">{t(lang, "teachers.table_missing")}</p>
        ) : error ? (
          <p className="empty-state">{t(lang, "common.list_error")}</p>
        ) : teachers.length === 0 ? (
          <p className="empty-state">
            {q ? t(lang, "teachers.empty_search") : t(lang, "teachers.empty")}
          </p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl exam-print">
              <thead>
                <tr>
                  <th>{t(lang, "teacher.photo.col")}</th>
                  <th>{t(lang, "exam.result.serial")}</th>
                  <th>{t(lang, "col.name")}</th>
                  <th>{t(lang, "col.father")}</th>
                  <th>{t(lang, "teacher.form.phone")}</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((tr, i) => {
                  // دوسری لائن — باقی تفصیل (خالی چیزیں نہیں دکھتیں)
                  const detailParts = [
                    tr.cnic
                      ? `${t(lang, "teacher.form.cnic")}: ${tr.cnic}`
                      : null,
                    tr.qualification
                      ? `${t(lang, "teacher.form.qualification")}: ${tr.qualification}`
                      : null,
                    tr.position
                      ? `${t(lang, "col.position")}: ${tr.position}`
                      : null,
                    `${t(lang, "col.dept")}: ${t(lang, `dept.${tr.department}`)}`,
                    `${t(lang, "col.section")}: ${t(lang, `section.${tr.section}`)}`,
                    `${t(lang, "col.joining")}: ${formatDate(tr.joining_date)}`,
                    tr.address
                      ? `${t(lang, "student.form.address")}: ${tr.address}`
                      : null,
                  ].filter((x): x is string => !!x);
                  return (
                    <Fragment key={tr.id}>
                      <tr>
                        <td rowSpan={2}>
                          {photoUrls.get(tr.id) ? (
                            <span className="avatar">
                              <img src={photoUrls.get(tr.id)!} alt="" />
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td rowSpan={2}>{urduNumber((i + 1))}</td>
                        <td>{tr.name}</td>
                        <td>{tr.father_name}</td>
                        <td dir="ltr">{tr.phone ?? "—"}</td>
                      </tr>
                      <tr>
                        <td colSpan={3} className="print-detail">
                          {detailParts.join(" — ")}
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
