/**
 * سال کی رپورٹ — طالبات کی گنتی (سرور صفحہ)
 * صرف دیکھنے کے لیے ہے۔ سال چنیں + حصہ چنیں → خلاصہ (کل/فعال/خارج)
 * + شعبے کے حساب سے + جماعت کے حساب سے + پرنٹ۔ گنتی اندراج سے بنتی ہے۔
 * شعبے کی اجازت: جسے ایک حصہ دکھتا ہے اسے صرف اس کی گنتی دکھے گی
 * (حاضری کی جماعت وار رپورٹ والا طریقہ)۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import PrintButton from "@/components/PrintButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyAllowedSections, getMySectionFilter } from "@/lib/permissions";
import { getMyMadrasa, getMyMadrasaName, getMyMadrasaAddress } from "@/lib/students";
import { buildYearSummary, getAllAcademicYears } from "@/lib/academicYears";
import { parseYearCounts, yearSummaryFromCounts } from "@/lib/reportTotals";
import { SECTION_IDS, type SectionId } from "@/lib/students";
import YearReportFilters from "./YearReportFilters";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { urduNumber } from "@/lib/urduFormat";

export default async function YearReportPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; section?: string }>;
}) {
  const supabase = await createClient();
  const [allowedSections, lang, madrasaNameRaw, madrasaAddress, mine] =
    await Promise.all([
      getMyAllowedSections(supabase),
      getMyLanguage(),
      getMyMadrasaName(supabase),
      getMyMadrasaAddress(supabase),
      getMyMadrasa(supabase),
    ]);
  const madrasaName = madrasaNameRaw ?? t(lang, "app.name");
  const years = mine
    ? await getAllAcademicYears(supabase, mine.madrasaId)
    : [];
  const sp = await searchParams;
  const current = years.find((y) => y.is_current) ?? years[0] ?? null;
  const year =
    years.find((y) => y.id === (sp.year ?? "").trim()) ?? current;
  const section: SectionId | "all" = getMySectionFilter(
    allowedSections,
    sp.section,
  );

  if (!mine || years.length === 0 || !year) {
    return (
      <div className="module-view open">
        <div className="page-card">
          <div className="page-head">
            <BackButton href="/departments/reports" />
            <h2>{t(lang, "year_report.title")}</h2>
          </div>
          <p className="sub">{t(lang, "settings.year.no_years")}</p>
          <div className="form-actions">
            <Link className="btn-primary" href="/departments/settings">
              {t(lang, "settings.title")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // رفتار (SQL 085): گنتیاں ایک سوال میں — RPC نہ چلے (SQL ابھی
  // نہیں چلی) یا شکل ٹھیک نہ ہو تو پرانا رستہ سارے اندراج منگوائے گا۔
  // حصے کا فلٹر پرانا والا ہی ہے: چنا ہوا حصہ، ورنہ اجازت والا ایک
  // حصہ، ورنہ دونوں۔
  const rpcSection =
    section !== "all"
      ? section
      : allowedSections.size < 2
        ? ([...allowedSections][0] ?? "__none__")
        : null;
  let summary = null as ReturnType<typeof buildYearSummary> | null;
  try {
    const { data, error } = await supabase.rpc("get_year_report_counts", {
      p_year_id: year.id,
      p_section: rpcSection,
    });
    if (!error) {
      const counts = parseYearCounts(data);
      if (counts) {
        summary = yearSummaryFromCounts(
          counts,
          t(lang, "att.report.no_class"),
        );
      }
    }
  } catch {
    summary = null;
  }
  if (!summary) {
    // پرانا رستہ — گنتی سارے اندراجوں سے، حصوں میں لیں (fetchAllRows)
    const { data: enrData } = await fetchAllRows(() => {
      let enrQuery = supabase
        .from("enrollments")
        .select("class_name, department, section, status")
        .eq("madrasa_id", mine.madrasaId)
        .eq("academic_year_id", year.id);
      if (section !== "all") {
        enrQuery = enrQuery.eq("section", section);
      }
      if (allowedSections.size < 2) {
        enrQuery = enrQuery.eq(
          "section",
          [...allowedSections][0] ?? "__none__",
        );
      }
      return enrQuery;
    });
    summary = buildYearSummary(
      (enrData ?? []) as {
        class_name: string | null;
        department: string;
        section: string;
        status: string;
      }[],
      t(lang, "att.report.no_class"),
    );
  }

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/reports" />
          <h2>{t(lang, "year_report.title")}</h2>
          <span className="page-count">{year.label}</span>
        </div>

        <div className="print-only print-sheet-head">
          <h2>{madrasaName}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {t(lang, "year_report.title")} — {year.label}
          </p>
        </div>

        <YearReportFilters
          yearId={year.id}
          years={years}
          section={section}
          allowedSections={[...allowedSections]}
          lang={lang}
        />

        <div className="form-actions no-print">
          <PrintButton lang={lang} />
        </div>

        {summary.total === 0 ? (
          <p className="empty-state">{t(lang, "year_report.empty")}</p>
        ) : (
          <>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "att.report.total")}</span>
                <strong>{urduNumber(summary.total)}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "person.status.active")}</span>
                <strong>{urduNumber(summary.active)}</strong>
              </div>
              <div className="row">
                <span>{t(lang, "person.status.withdrawn")}</span>
                <strong>{urduNumber(summary.withdrawn)}</strong>
              </div>
            </div>

            <h3 className="form-section-title">
              {t(lang, "year_report.by_department")}
            </h3>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t(lang, "col.dept")}</th>
                    <th>{t(lang, "person.status.active")}</th>
                    <th>{t(lang, "person.status.withdrawn")}</th>
                    <th>{t(lang, "att.report.total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.byDepartment.map((row) => (
                    <tr key={row.department}>
                      <td>{t(lang, `dept.${row.department}`)}</td>
                      <td>{urduNumber(row.active)}</td>
                      <td>{urduNumber(row.withdrawn)}</td>
                      <td>{urduNumber(row.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3 className="form-section-title">
              {t(lang, "year_report.by_class")}
            </h3>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t(lang, "col.class")}</th>
                    <th>{t(lang, "col.dept")}</th>
                    <th>{t(lang, "students.section_filter")}</th>
                    <th>{t(lang, "person.status.active")}</th>
                    <th>{t(lang, "person.status.withdrawn")}</th>
                    <th>{t(lang, "att.report.total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.byClass.map((row) => (
                    <tr
                      key={`${row.department}|${row.section}|${row.class_name}`}
                    >
                      <td>{row.class_name}</td>
                      <td>{t(lang, `dept.${row.department}`)}</td>
                      <td>{t(lang, `section.${row.section}`)}</td>
                      <td>{urduNumber(row.active)}</td>
                      <td>{urduNumber(row.withdrawn)}</td>
                      <td>{urduNumber(row.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
