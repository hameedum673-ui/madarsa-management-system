/**
 * مرحلہ 21 — فلاحی کام کی فہرست (سرور صفحہ)
 * صرف اپنے مدرسے کا ریکارڈ نظر آتا ہے — RLS پالیسی یہ یقین دلاتی ہے۔
 * کل معاونت صرف فعال اندراجات کی ہے — منسوخ اندراج اس میں نہیں گنا جاتا۔
 * میز ابھی نہ بنی ہو (migration 015 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { parseListTotal } from "@/lib/listTotals";
import { getMyAllowedSections, getMySectionFilter } from "@/lib/permissions";
import { SECTION_IDS } from "@/lib/students";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { parsePage, pageRange, pageCount } from "@/lib/pagination";
import Pagination from "@/components/Pagination";
import { type WelfareRecord } from "@/lib/welfare";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function WelfarePage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; page?: string }>;
}) {
  const supabase = await createClient();
  const lang = await getMyLanguage();
  // مرحلہ 59 — صفحہ بندی (ہر صفحے پر 20 ریکارڈ)
  const params = await searchParams;
  // فلاحی فلٹر — شعبہ (بنین / بنات)، طلبہ کے ریکارڈ سے
  const allowedSections = await getMyAllowedSections(supabase);
  const section = getMySectionFilter(allowedSections, params.section);
  const sectionEq = section !== "all" ? section : null;
  const page = parsePage(params.page);
  const { from, to } = pageRange(page);
  let query = supabase
    .from("welfare_records")
    .select("id, record_number, kind, amount, record_date, status, students(name, father_name, registration_number, section)", { count: "exact" });
  if (sectionEq) query = query.eq("students.section", sectionEq);
  // رفتار (086): فہرست اور کل ایک ساتھ — کل RPC سے ایک عدد
  const [{ data, error, count }, totalRpc] = await Promise.all([
    query
      .order("record_date", { ascending: false })
      .order("record_number", { ascending: false })
      .range(from, to),
    supabase.rpc("get_list_total", {
      p_kind: "welfare",
      p_section: sectionEq,
    }),
  ]);

  const records = (data ?? []) as unknown as WelfareRecord[];
  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";
  const pages = pageCount(count);
  // مرحلہ 59 — کل معاونت — پوری فہرست سے (صرف اس صفحے سے نہیں)
  let totalAid = totalRpc.error ? null : parseListTotal(totalRpc.data);
  if (totalAid === null) {
    // پرانا رستہ — SQL 086 نہ چلی ہو تو ساری قطاریں حصوں میں
    const { data: totalData } = await fetchAllRows(() => {
      let totalQuery = supabase
        .from("welfare_records")
        .select("amount, students(section)")
        .eq("status", "active");
      if (sectionEq) totalQuery = totalQuery.eq("students.section", sectionEq);
      return totalQuery;
    });
    totalAid = (totalData ?? []).reduce(
      (sum, r) => sum + ((r as { amount: number }).amount ?? 0),
      0,
    );
  }

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/welfare-expenses" />
          <h2>{t(lang, "welfare.title")}</h2>
          <span className="page-count">
            {t(lang, "welfare.total_aid", {
              total: urduNumber(totalAid),
            })}
          </span>
          <span className="spacer" />
          <Link className="btn-primary" href="/departments/welfare/new">
            {t(lang, "welfare.add")}
          </Link>
        </div>

        <AutoFilterForm className="att-controls">
          <label className="field">
            <span className="field-label">
              {t(lang, "students.section_filter")}
            </span>
            <select className="field-input" name="section" defaultValue={section}>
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
          <p className="empty-state">{t(lang, "welfare.table_missing")}</p>
        ) : error ? (
          <p className="empty-state">{t(lang, "common.list_error")}</p>
        ) : records.length === 0 ? (
          <p className="empty-state">{t(lang, "welfare.empty")}</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "welfare.col_record")}</th>
                  <th>{t(lang, "col.student")}</th>
                  <th>{t(lang, "col.type")}</th>
                  <th>{t(lang, "col.amount")}</th>
                  <th>{t(lang, "col.date")}</th>
                  <th>{t(lang, "col.status")}</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/departments/welfare/${r.id}`}>
                        {r.record_number}
                      </Link>
                    </td>
                    <td>
                      <Link href={`/departments/welfare/${r.id}`}>
                        {r.students?.name ?? "—"}
                      </Link>
                    </td>
                    <td>{t(lang, `welfare.kind.${r.kind}`)}</td>
                    <td>{urduNumber(r.amount)}</td>
                    <td>{formatDate(r.record_date)}</td>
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
