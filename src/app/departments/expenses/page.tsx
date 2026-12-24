/**
 * مرحلہ 16 — اخراجات کی فہرست (سرور صفحہ)
 * صرف اپنے مدرسے کے اخراجات نظر آتے ہیں — RLS پالیسی یہ یقین دلاتی ہے۔
 * مہینے کا فلٹر: پہلے مہینہ چنیں، پھر "دکھائیں" دبائیں (فہرست اسی مہینے کی
 * دکھائی جاتی ہے)؛ "سب" چننے پر سارے اخراجات دکھائے جاتے ہیں۔
 * کل خرچ صرف فعال اخراجات کا ہے — منسوخ خرچ اس میں نہیں گنا جاتا۔
 * میز ابھی نہ بنی ہو (migration 012 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import {
  parseExpensesTotal,
  sumExpenseAmounts,
} from "@/lib/expensesTotals";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { getMyAllowedSections, getMySectionFilter } from "@/lib/permissions";
import { SECTION_IDS, getMyMadrasa, type SectionId } from "@/lib/students";
import { linkedVoucherSources } from "@/lib/linkedVoucher";
import { parsePage, pageRange, pageCount } from "@/lib/pagination";
import Pagination from "@/components/Pagination";
import {
  currentMonthInKarachi,
  formatMonthUrdu,
  isValidMonth,
} from "@/lib/fees";
import type { Expense } from "@/lib/expenses";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

/** "2026-11" کا اگلا مہینہ — "2026-12-01" */
function nextMonthStart(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m, 1);
  return d.toISOString().slice(0, 7) + "-01";
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; section?: string; page?: string }>;
}) {
  const params = await searchParams;
  const rawMonth = params.month ?? currentMonthInKarachi();
  const month: string | "all" =
    rawMonth === "all" ? "all" : isValidMonth(rawMonth) ? rawMonth : currentMonthInKarachi();

  const supabase = await createClient();
  // رفتار: زبان، اجازت والے شعبے اور اپنی شناخت ایک ساتھ پوچھیں
  const [lang, allowedSections, mine] = await Promise.all([
    getMyLanguage(),
    // مرحلہ 62 — اجازت والے شعبے + چنا ہوا شعبہ (بنین / بنات / سب)
    getMyAllowedSections(supabase),
    getMyMadrasa(supabase),
  ]);
  const section = getMySectionFilter(allowedSections, params.section);
  const sectionEq =
    section !== "all"
      ? section
      : allowedSections.size < 2
        ? ([...allowedSections][0] ?? "__none__")
        : null;
  // مرحلہ 59 — صفحہ بندی (ہر صفحے پر 20 ریکارڈ)
  const page = parsePage(params.page);
  const { from, to } = pageRange(page);

  let query = supabase
    .from("expenses")
    .select(
      "id, voucher_number, title, category, section, amount, expense_date, payment_method, status",
      { count: "exact" },
    )
    .order("expense_date", { ascending: false })
    .order("voucher_number", { ascending: false });
  if (month !== "all") {
    query = query
      .gte("expense_date", `${month}-01`)
      .lt("expense_date", nextMonthStart(month));
  }
  if (sectionEq) query = query.eq("section", sectionEq);
  query = query.range(from, to);
  // رفتار (SQL 084): کل خرچ ایک عدد میں ڈیٹا بیس سے — فہرست کے ساتھ
  // ہی شروع کر دیں۔ RPC نہ چلے (SQL 084 ابھی نہیں چلی) یا شکل ٹھیک
  // نہ ہو تو نیچے پرانا رستہ ساری قطاریں منگوا کر وہی عدد بنائے گا۔
  const totalP: Promise<number | null> = (async () => {
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        "get_expenses_total",
        {
          p_month: month === "all" ? null : month,
          p_section: sectionEq,
        },
      );
      if (rpcError) return null;
      return parseExpensesTotal(rpcData);
    } catch {
      return null;
    }
  })();
  const [{ data, error, count }, rpcTotal] = await Promise.all([
    query,
    totalP,
  ]);

  const expenses = (data ?? []) as Expense[];
  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";
  const pages = pageCount(count);
  // مرحلہ 59 — کل خرچ — پوری فلٹر شدہ فہرست سے (صرف اس صفحے سے نہیں)
  let totalSpent = rpcTotal;
  if (totalSpent === null) {
    const { data: totalData } = await fetchAllRows(() => {
      let totalQuery = supabase
        .from("expenses")
        .select("amount")
        .eq("status", "active");
      if (month !== "all") {
        totalQuery = totalQuery
          .gte("expense_date", `${month}-01`)
          .lt("expense_date", nextMonthStart(month));
      }
      if (sectionEq) totalQuery = totalQuery.eq("section", sectionEq);
      return totalQuery;
    });
    totalSpent = sumExpenseAmounts(
      totalData as { amount: number | null }[] | null,
    );
  }
  // منسلک واؤچر (تنخواہ/پیشگی/وظائف/طلبہ اخراجات) — فہرست میں نوٹ آئے گا
  const linkedSources = mine
    ? await linkedVoucherSources(
        supabase,
        mine.madrasaId,
        expenses.filter((e) => e.status === "active").map((e) => e.id),
      )
    : new Map();

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton />
          <h2>{t(lang, "expenses.title")}</h2>
          <span className="page-count">
            {t(lang, "expenses.total_spent", { total: urduNumber(totalSpent) })}
          </span>
          <span className="spacer" />
          <Link className="btn-ghost" href="/departments/expenses/import">
            {t(lang, "fin_import.expenses.link")}
          </Link>
          <Link className="btn-primary" href="/departments/expenses/new">
            {t(lang, "expenses.add")}
          </Link>
        </div>

        <AutoFilterForm className="att-controls">
          <label className="field">
            <span className="field-label">{t(lang, "fees.month")}</span>
            <input
              className="field-input"
              name="month"
              type="month"
              defaultValue={month === "all" ? "" : month}
            />
          </label>
          <label className="field">
            <span className="field-label">{t(lang, "students.section_filter")}</span>
            <select className="field-input" name="section" defaultValue={section}>
              <option value="all">{t(lang, "common.all")}</option>
              {SECTION_IDS.filter((s) => allowedSections.has(s)).map((s) => (
                <option key={s} value={s}>
                  {t(lang, `section.${s}`)}
                </option>
              ))}
            </select>
          </label>
          <Link className="btn-ghost" href="/departments/expenses?month=all">
            {t(lang, "students.show_all")}
          </Link>
        </AutoFilterForm>

        {tableMissing ? (
          <p className="empty-state">
            {t(lang, "expenses.table_missing")}
          </p>
        ) : error ? (
          <p className="empty-state">{t(lang, "common.list_error")}</p>
        ) : expenses.length === 0 ? (
          <p className="empty-state">
            {t(lang, "expenses.empty")}
          </p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "exp.col_voucher")}</th>
                  <th>{t(lang, "exp.col_title")}</th>
                  <th>{t(lang, "exp.col_category")}</th>
                  <th>{t(lang, "col.section")}</th>
                  <th>{t(lang, "exp.col_amount")}</th>
                  <th>{t(lang, "col.date")}</th>
                  <th>{t(lang, "col.method")}</th>
                  <th>{t(lang, "col.status")}</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <Link href={`/departments/expenses/${e.id}`}>
                        {e.voucher_number}
                      </Link>
                    </td>
                    <td>
                      <Link href={`/departments/expenses/${e.id}`}>
                        {e.title}
                      </Link>
                      {linkedSources.has(e.id) ? (
                        <div className="sub">
                          {t(lang, `exp.linked.${linkedSources.get(e.id)}`)}
                        </div>
                      ) : null}
                    </td>
                    <td>{t(lang, `exp.cat.${e.category}`)}</td>
                    <td>{t(lang, `section.${(e.section ?? "banat") as SectionId}`)}</td>
                    <td>{urduNumber(e.amount)}</td>
                    <td>{formatDate(e.expense_date)}</td>
                    <td>{t(lang, `fee.method.${e.payment_method}`)}</td>
                    <td>
                      <span
                        className={`badge${e.status === "voided" ? " badge-withdrawn" : ""}`}
                      >
                        {t(lang, `fee.status.${e.status}`)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {month !== "all" ? (
          <p className="sub">
            {t(lang, "expenses.shown_month", { month: formatMonthUrdu(month) })}
          </p>
        ) : null}

        <Pagination page={page} totalPages={pages} params={params} lang={lang} />

      </div>
    </div>
  );
}
