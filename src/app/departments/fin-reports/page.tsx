/**
 * مرحلہ 23 — مالیاتی رپورٹس (سرور صفحہ، صرف دیکھنے کے لیے)
 * کوئی نئی میز نہیں — رپورٹ فیس کی رسیدوں (fee_payments)، عطیات
 * (donations)، اخراجات (expenses) اور زکوٰۃ (zakat_records) سے بنتی ہے۔
 * منسوخ اندراج رپورٹ میں نہیں گنا جاتا۔
 * زکوٰۃ الگ فنڈ ہے — بیلنس میں کبھی نہیں ملتی، صرف الگ دکھائی جاتی ہے۔
 * تاریخ کی حد چنیں، پھر "دکھائیں" دبائیں۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import PrintButton from "@/components/PrintButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import {
  SECTION_IDS,
  getMyMadrasaName,
  getMyMadrasaAddress,
  type SectionId,
} from "@/lib/students";
import {
  getMyAllowedSections,
  getMySectionFilter,
} from "@/lib/permissions";
import { todayInKarachi } from "@/lib/attendance";
import { currentMonthInKarachi } from "@/lib/fees";
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
} from "@/lib/expenses";
import { t } from "@/i18n/dictionary";
import { getMyLanguage } from "@/lib/language";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";
import {
  legacyFinanceReport,
  nextDay,
  parseFinanceReport,
  sectionParam,
  type FinanceReport,
} from "@/lib/reportTotals";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export default async function FinReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; section?: string }>;
}) {
  const params = await searchParams;
  const today = todayInKarachi();
  const defaultFrom = `${currentMonthInKarachi()}-01`;
  const rawFrom = params.from ?? defaultFrom;
  const rawTo = params.to ?? today;
  const from = isValidDate(rawFrom) && rawFrom <= today ? rawFrom : defaultFrom;
  const to = isValidDate(rawTo) && rawTo <= today && rawTo >= from ? rawTo : today;

  const supabase = await createClient();
  // پرنٹ والے سرنامے کے لیے مدرسے کا نام + اجازت والے شعبے — ایک ساتھ
  const [lang, madrasaNameRaw, allowedSections, madrasaAddress] =
    await Promise.all([
    getMyLanguage(),
    getMyMadrasaName(supabase),
    getMyAllowedSections(supabase),
    getMyMadrasaAddress(supabase),
  ]);
  const madrasaName = madrasaNameRaw ?? t(lang, "app.name");
  // مرحلہ 55 — چنا ہوا شعبہ (بنین / بنات / سب)
  const section = getMySectionFilter(allowedSections, params.section);
  const effectiveSections =
    section === "all" ? allowedSections : new Set<SectionId>([section]);

  // رفتار (SQL 085): مالی خلاصہ ایک سوال میں — RPC نہ چلے (SQL ابھی
  // نہیں چلی) یا شکل ٹھیک نہ ہو تو پرانا رستہ ساری قطاریں منگوا کر
  // وہی عدد بنائے گا۔ اس صفحے پر فیس ادائیگی کی تاریخ سے گنی جاتی
  // ہے (payment_date) — پرانا اصول ویسا ہی ہے؛ آخری تاریخ شامل رکھنے
  // کے لیے RPC کو اگلا دن دیا جاتا ہے۔
  let finance: FinanceReport | null = null;
  let tableMissing = false;
  try {
    const { data, error } = await supabase.rpc("get_finance_report", {
      p_from: from,
      p_to: nextDay(to),
      p_fee_by: "payment_date",
      p_section: sectionParam(effectiveSections),
      p_voided: false,
      p_by_month: false,
    });
    if (!error) finance = parseFinanceReport(data);
  } catch {
    finance = null;
  }
  if (!finance) {
    // پرانا رستہ — پانچوں سوال ایک ساتھ، حساب ویسا ہی ہے
    const [
      { data: feesData, error: feesError },
      { data: expensesData, error: expensesError },
      { data: donationsData, error: donationsError },
      { data: zakatData, error: zakatError },
      { data: ushrData },
    ] = await Promise.all([
      fetchAllRows(() =>
        supabase
          .from("fee_payments")
          .select("amount, students(section)")
          .gte("payment_date", from)
          .lte("payment_date", to)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("expenses")
          .select("amount, category, section")
          .gte("expense_date", from)
          .lte("expense_date", to)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("donations")
          .select("amount, section")
          .gte("donation_date", from)
          .lte("donation_date", to)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("zakat_records")
          .select("amount, kind, section")
          .gte("record_date", from)
          .lte("record_date", to)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("ushr_records")
          .select("amount, kind, section")
          .gte("record_date", from)
          .lte("record_date", to)
          .eq("status", "active"),
      ),
    ]);
    const inSection = (section: string | null | undefined) =>
      effectiveSections.has((section ?? "banat") as SectionId);
    const fees = ((feesData ?? []) as unknown as {
      amount: number;
      students: { section: string } | null;
    }[]).filter((f) => inSection(f.students?.section));
    const expenses = ((expensesData ?? []) as {
      amount: number;
      category: ExpenseCategory;
      section: string;
    }[]).filter((e) => inSection(e.section));
    const donations = ((donationsData ?? []) as {
      amount: number;
      section: string;
    }[]).filter((d) => inSection(d.section));
    const zakat = ((zakatData ?? []) as {
      amount: number;
      kind: string;
      section: string;
    }[]).filter((r) => inSection(r.section));
    const ushr = ((ushrData ?? []) as {
      amount: number;
      kind: string;
      section: string;
    }[]).filter((r) => inSection(r.section));
    tableMissing =
      (feesError as { code?: string } | null)?.code === "42P01" ||
      (expensesError as { code?: string } | null)?.code === "42P01" ||
      (donationsError as { code?: string } | null)?.code === "42P01" ||
      (zakatError as { code?: string } | null)?.code === "42P01";
    finance = legacyFinanceReport({
      fees,
      donations,
      zakat,
      ushr,
      expenses,
      voidedNumbers: [],
    });
  }

  const feesTotal = finance.feesTotal;
  const donationsTotal = finance.donationsTotal;
  // مرحلہ 49 — تقسیم ختم: صرف "وصولی" گنی جاتی ہے
  const zakatReceived = finance.zakatReceived;
  const ushrReceived = finance.ushrReceived;
  const incomeTotal =
    feesTotal + donationsTotal + zakatReceived + ushrReceived;
  const expensesTotal = finance.expensesTotal;
  const balance = incomeTotal - expensesTotal;

  const byCategory = finance.byCategory;
  const categoryRows = EXPENSE_CATEGORIES.filter(
    (c) => (byCategory.get(c) ?? 0) > 0,
  ).sort((a, b) => (byCategory.get(b) ?? 0) - (byCategory.get(a) ?? 0));


  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/reports-hub" />
          <h2>{t(lang, "finreports.title")}</h2>
          <span className="page-count">
            {t(lang, "finreports.range", {
              from: formatDate(from),
              to: formatDate(to),
            })}
          </span>
          <PrintButton lang={lang} />
        </div>

        {/* پرنٹ والا سرنامہ — مدرسے کا نام، تاریخ کی حد، شعبہ */}
        <div className="print-only print-box">
          <h2>{madrasaName}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {t(lang, "finreports.title")} —{" "}
            {t(lang, "finreports.range", {
              from: formatDate(from),
              to: formatDate(to),
            })}
            {section !== "all"
              ? ` — ${t(lang, "section." + section)}`
              : ""}
          </p>
        </div>

        <AutoFilterForm className="att-controls no-print">
          <label className="field">
            <span className="field-label">{t(lang, "finreports.from_label")}</span>
            <input
              className="field-input"
              name="from"
              type="date"
              defaultValue={from}
            />
          </label>
          <label className="field">
            <span className="field-label">{t(lang, "finreports.to_label")}</span>
            <input
              className="field-input"
              name="to"
              type="date"
              defaultValue={to}
            />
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
                  {t(lang, s === "banin" ? "section.banin" : "section.banat")}
                </option>
              ))}
            </select>
          </label>
        </AutoFilterForm>

        <p className="sub">{t(lang, "finreports.note")}</p>

        {tableMissing ? (
          <p className="empty-state">{t(lang, "finreports.table_missing")}</p>
        ) : (
          <>
            <h3 className="form-section-title">
              {t(lang, "monthly.summary_title")}
            </h3>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "finreports.fees")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(feesTotal),
                  })}
                  {" — "}
                  {urduNumber(finance.feesCount)}{" "}
                  {t(lang, "finreports.receipts")}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "finreports.donations")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(donationsTotal),
                  })}
                  {" — "}
                  {urduNumber(finance.donationsCount)}{" "}
                  {t(lang, "finreports.donations")}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "finreports.zakat_received")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(zakatReceived),
                  })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "finreports.ushr_received")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(ushrReceived),
                  })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "finreports.total_income")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(incomeTotal),
                  })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "finreports.expenses")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(expensesTotal),
                  })}
                  {" — "}
                  {urduNumber(finance.expensesCount)}{" "}
                  {t(lang, "finreports.expenses")}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "finreports.balance")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(balance),
                  })}
                </span>
              </div>
            </div>

            <h3 className="form-section-title">
              {t(lang, "fund.cat.zakat")}
            </h3>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "finreports.zakat_received_total")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(zakatReceived),
                  })}
                </span>
              </div>
            </div>

            <h3 className="form-section-title">
              {t(lang, "fund.cat.ushr")}
            </h3>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "finreports.ushr_received_total")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(ushrReceived),
                  })}
                </span>
              </div>
            </div>

            <h3 className="form-section-title">
              {t(lang, "finreports.by_category")}
            </h3>
            {categoryRows.length === 0 ? (
              <p className="empty-state">
                {t(lang, "finreports.no_expenses")}
              </p>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "finreports.col_category")}</th>
                      <th>{t(lang, "finreports.col_amount")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categoryRows.map((c) => (
                      <tr key={c}>
                        <td>{t(lang, `exp.cat.${c}`)}</td>
                        <td>
                          {t(lang, "common.money", {
                            n: urduNumber((byCategory.get(c) ?? 0)),
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}


            <div className="form-actions no-print">
              <Link className="btn-ghost" href="/departments/monthly">
                {t(lang, "finreports.view_monthly")}
              </Link>
              <Link className="btn-ghost" href="/departments/yearly">
                {t(lang, "finreports.view_yearly")}
              </Link>
            </div>
          </>
        )}

      </div>
    </div>
  );
}
