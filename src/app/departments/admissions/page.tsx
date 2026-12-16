/**
 * مرحلہ 9 — نئے داخلوں کی فہرست (سرور صفحہ)
 * صرف اپنے مدرسے کی درخواستیں نظر آتی ہیں — RLS پالیسی یہ یقین دلاتی ہے۔
 * میز ابھی نہ بنی ہو (migration 007 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import {
  legacyAdmissionsCounts,
  parseAdmissionsCounts,
} from "@/lib/listTotals";
import { parsePage, pageRange, pageCount } from "@/lib/pagination";
import Pagination from "@/components/Pagination";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  ADMISSION_STATUS_IDS,
  ADMISSION_TYPE_IDS,
  type Admission,
  type AdmissionStatus,
} from "@/lib/admissions";
import type { AdmissionType } from "@/lib/students";
import {
  DEPARTMENT_IDS,
  SECTION_IDS,
  type DepartmentId,
  type SectionId,
} from "@/lib/students";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function AdmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    section?: string;
    admission_type?: string;
    department?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const rawStatus = params.status ?? "all";
  const status: AdmissionStatus | "all" = (
    ADMISSION_STATUS_IDS as string[]
  ).includes(rawStatus)
    ? (rawStatus as AdmissionStatus)
    : "all";

  // مرحلہ 74 — داخلے کی قسم کا فلٹر (پہلے سے "سب")
  const rawAdmissionType = params.admission_type ?? "all";
  const admissionType: AdmissionType | "all" = (
    ADMISSION_TYPE_IDS as string[]
  ).includes(rawAdmissionType)
    ? (rawAdmissionType as AdmissionType)
    : "all";

  // مرحلہ 51 — شعبے کا فلٹر (پہلے سے "سب")
  const supabase = await createClient();
  const langP = getMyLanguage();
  // مرحلہ 54 — اجازت والے شعبے (بنین / بنات)
  const allowedSections = await getMyAllowedSections(supabase);
  const lang = await langP;
  const rawSection = params.section ?? "all";
  const section: SectionId | "all" =
    (SECTION_IDS as string[]).includes(rawSection) &&
    allowedSections.has(rawSection as SectionId)
      ? (rawSection as SectionId)
      : "all";
  // شعبہ جات کا فلٹر (پہلے سے "سب")
  const rawDepartment = params.department ?? "all";
  const department: DepartmentId | "all" =
    (DEPARTMENT_IDS as string[]).includes(rawDepartment)
      ? (rawDepartment as DepartmentId)
      : "all";

  // مرحلہ 58 — صفحہ بندی (ہر صفحے پر 20 ریکارڈ)
  const page = parsePage(params.page);
  const { from, to } = pageRange(page);

  let query = supabase
    .from("admissions")
    .select("id, applicant_name, father_name, department, section, class_name, admission_type, status, created_at", { count: "exact" })
    .order("created_at", { ascending: false });
  if (status !== "all") query = query.eq("status", status);
  if (section !== "all") query = query.eq("section", section);
  if (department !== "all") query = query.eq("department", department);
  if (admissionType !== "all")
    query = query.eq("admission_type", admissionType);
  if (allowedSections.size < 2)
    query = query.eq("section", [...allowedSections][0] ?? "__none__");
  query = query.range(from, to);
  // رفتار (086): فہرست اور حالت وار گنتی ایک ساتھ — گنتی RPC سے
  const [{ data, error, count }, countsRpc] = await Promise.all([
    query,
    supabase.rpc("get_admissions_counts"),
  ]);

  const admissions = (data ?? []) as Admission[];
  const pages = pageCount(count);
  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";

  // حالت کے حساب سے گنتی (فلٹر سے آزاد — فہرست کے اوپر خلاصہ)
  let counts = countsRpc.error
    ? null
    : parseAdmissionsCounts(countsRpc.data);
  if (counts === null) {
    // پرانا رستہ — SQL 086 نہ چلی ہو تو ساری قطاریں حصوں میں
    const { data: allData } = await fetchAllRows(() =>
      supabase.from("admissions").select("status"),
    );
    counts = legacyAdmissionsCounts(
      (allData ?? []) as { status: AdmissionStatus }[],
    );
  }

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/admissions-students" />
          <h2>{t(lang, "module.admissions")}</h2>
          <span className="page-count">
            {t(lang, "admissions.count", {
              all: urduNumber(counts.all),
              pending: urduNumber(counts.pending),
              approved: urduNumber(counts.approved),
              rejected: urduNumber(counts.rejected),
            })}
          </span>
          <span className="spacer" />
          <Link className="btn-primary" href="/departments/admissions/new">
            {t(lang, "admissions.add")}
          </Link>
        </div>

        <AutoFilterForm className="att-controls">
          <label className="att-field">
            <span className="att-label">{t(lang, "admissions.filter_status")}</span>
            <select
              className="att-input"
              name="status"
              defaultValue={status}
            >
              <option value="all">{t(lang, "common.all")}</option>
              {ADMISSION_STATUS_IDS.map((s) => (
                <option key={s} value={s}>
                  {t(lang, `admission.status.${s}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="att-field">
            <span className="att-label">{t(lang, "admissions.filter_type")}</span>
            <select
              className="att-input"
              name="admission_type"
              defaultValue={admissionType}
            >
              <option value="all">{t(lang, "common.all")}</option>
              {ADMISSION_TYPE_IDS.map((t2) => (
                <option key={t2} value={t2}>
                  {t(lang, `admission.type.${t2}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="att-field">
            <span className="att-label">{t(lang, "col.dept")}</span>
            <select
              className="att-input"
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
          <label className="att-field">
            <span className="att-label">{t(lang, "admissions.filter_section")}</span>
            <select
              className="att-input"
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

        {tableMissing ? (
          <p className="empty-state">{t(lang, "admissions.table_missing")}</p>
        ) : error ? (
          <p className="empty-state">{t(lang, "common.list_error")}</p>
        ) : admissions.length === 0 ? (
          <p className="empty-state">{t(lang, "admissions.empty")}</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "col.name")}</th>
                  <th>{t(lang, "col.father")}</th>
                  <th>{t(lang, "col.dept")}</th>
                  <th>{t(lang, "col.section")}</th>
                  <th>{t(lang, "col.class")}</th>
                  <th>{t(lang, "col.type")}</th>
                  <th>{t(lang, "col.request_date")}</th>
                  <th>{t(lang, "col.status")}</th>
                </tr>
              </thead>
              <tbody>
                {admissions.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link href={`/departments/admissions/${a.id}`}>
                        {a.applicant_name}
                      </Link>
                    </td>
                    <td>{a.father_name}</td>
                    <td>{t(lang, `dept.${a.department}`)}</td>
                    <td>{t(lang, `section.${a.section}`)}</td>
                    <td>{a.class_name ?? "—"}</td>
                    <td>{t(lang, `admission.type.${a.admission_type}`)}</td>
                    <td>{formatDate(a.created_at)}</td>
                    <td>
                      <span
                        className={`badge${a.status === "rejected" ? " badge-withdrawn" : ""}`}
                      >
                        {t(lang, `admission.status.${a.status}`)}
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
