/**
 * مرحلہ 18 — سالانہ حسابات (سرور صفحہ، صرف دیکھنے کے لیے)
 * کوئی نئی میز نہیں — خلاصہ فیس کی رسیدوں (fee_payments) اور اخراجات
 * (expenses) سے بنتا ہے۔ منسوخ رسید اور منسوخ خرچ خلاصے میں نہیں گنے جاتے۔
 * سال چنیں (عیسوی سال)، پھر "دکھائیں" دبائیں۔
 * مرحلہ 39 — سال کا ابتدائی بقیہ + اختتامی بقیہ + مہینوں کی بندش کی حالت
 * + پورا سال بند کرنا۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import PrintButton from "@/components/PrintButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { t } from "@/i18n/dictionary";
import {
  SECTION_IDS,
  SECTION_LABELS,
  type SectionId,
} from "@/lib/students";
import { getMySectionFilter } from "@/lib/permissions";
import { getReportIdentity } from "@/lib/reportIdentity";
import { formatMonthUrdu } from "@/lib/fees";
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
} from "@/lib/expenses";
import { getBalanceBefore } from "@/lib/monthClosing";
import {
  legacyFinanceReport,
  parseFinanceReport,
  sectionParam,
  type FinanceReport,
} from "@/lib/reportTotals";
import CloseYearButton from "@/app/departments/yearly/CloseYearButton";
import { karachiParts, urduNumber } from "@/lib/urduFormat";
import { normalizeDigits } from "@/lib/parseNumber";

/** پاکستان کے وقت کے مطابق موجودہ عیسوی سال */
function currentYearInKarachi(): string {
  return String(karachiParts(new Date()).year);
}

function isValidYear(value: string): boolean {
  if (!/^\d{4}$/.test(value)) return false;
  const y = Number(value);
  return y >= 2000 && y <= 2100;
}

const MONTHS = [
  "01", "02", "03", "04", "05", "06",
  "07", "08", "09", "10", "11", "12",
];

export default async function YearlyPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; section?: string }>;
}) {
  const params = await searchParams;
  const rawYear = normalizeDigits(params.year ?? currentYearInKarachi());
  const year = isValidYear(rawYear) ? rawYear : currentYearInKarachi();

  const supabase = await createClient();
  // شناخت ایک بار — زبان، نام، اجازت والے شعبے، پتہ (1102 درستی)
  const { lang, madrasaNameRaw, allowedSections, madrasaAddress } =
    await getReportIdentity(supabase);
  const madrasaName = madrasaNameRaw ?? t(lang, "app.name");
  // مرحلہ 55 — چنا ہوا شعبہ (بنین / بنات / سب)
  const section = getMySectionFilter(allowedSections, params.section);
  const effectiveSections =
    section === "all" ? allowedSections : new Set<SectionId>([section]);

  // رفتار (SQL 085): مالی خلاصہ ایک سوال میں — RPC نہ چلے (SQL ابھی
  // نہیں چلی) یا شکل ٹھیک نہ ہو تو پرانا رستہ ساری قطاریں منگوا کر
  // وہی عدد بنائے گا۔ فیس fee_month سے، باقی تاریخ سے (پرانا اصول)۔
  const financeP: Promise<FinanceReport | null> = (async () => {
    try {
      const { data, error } = await supabase.rpc("get_finance_report", {
        p_from: `${year}-01-01`,
        p_to: `${Number(year) + 1}-01-01`,
        p_fee_by: "fee_month_prefix",
        p_section: sectionParam(effectiveSections),
        p_voided: true,
        p_by_month: true,
      });
      if (error) return null;
      return parseFinanceReport(data);
    } catch {
      return null;
    }
  })();

  // مرحلہ 39 — سال کا ابتدائی بقیہ + مہینوں کی بندش کی حالت
  // (بندش کی میز نہ ہو تو سب مہینے کھلے مانے جاتے ہیں)
  const [financeRpc, openingBalance, closingsResult] = await Promise.all([
    financeP,
    getBalanceBefore(supabase, `${year}-01`, effectiveSections),
    supabase
      .from("month_closings")
      .select("month, is_closed")
      .gte("month", `${year}-01`)
      .lte("month", `${year}-12`),
  ]);
  const closedMonths = new Set<string>();
  try {
    const { data: closingsData } = closingsResult;
    for (const c of (closingsData ?? []) as {
      month: string;
      is_closed: boolean;
    }[]) {
      if (c.is_closed) closedMonths.add(c.month);
    }
  } catch {
    /* میز نہ ہو تو سب کھلے مانے جاتے ہیں */
  }

  let finance = financeRpc;
  let tableMissing = false;
  if (!finance) {
    // پرانا رستہ — دسوں سوال ایک ساتھ، حساب ویسا ہی ہے
    const [
      { data: feesData, error: feesError },
      { data: expensesData, error: expensesError },
      { data: donationsData, error: donationsError },
      { data: zakatData },
      { data: ushrData },
      { data: voidedFeesData },
      { data: voidedExpensesData },
      { data: voidedDonationsData },
      { data: voidedZakatData },
      { data: voidedUshrData },
    ] = await Promise.all([
      fetchAllRows(() =>
        supabase
          .from("fee_payments")
          .select("amount, fee_month, students(section)")
          .like("fee_month", `${year}-%`)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("expenses")
          .select("amount, category, expense_date, section")
          .gte("expense_date", `${year}-01-01`)
          .lt("expense_date", `${Number(year) + 1}-01-01`)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("donations")
          .select("amount, donation_date, section")
          .gte("donation_date", `${year}-01-01`)
          .lt("donation_date", `${Number(year) + 1}-01-01`)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("zakat_records")
          .select("kind, amount, record_date, section")
          .gte("record_date", `${year}-01-01`)
          .lt("record_date", `${Number(year) + 1}-01-01`)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("ushr_records")
          .select("kind, amount, record_date, section")
          .gte("record_date", `${year}-01-01`)
          .lt("record_date", `${Number(year) + 1}-01-01`)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("fee_payments")
          .select("receipt_number, students(section)")
          .like("fee_month", `${year}-%`)
          .eq("status", "voided"),
      ),
      fetchAllRows(() =>
        supabase
          .from("expenses")
          .select("voucher_number, section")
          .gte("expense_date", `${year}-01-01`)
          .lt("expense_date", `${Number(year) + 1}-01-01`)
          .eq("status", "voided"),
      ),
      fetchAllRows(() =>
        supabase
          .from("donations")
          .select("receipt_number, section")
          .gte("donation_date", `${year}-01-01`)
          .lt("donation_date", `${Number(year) + 1}-01-01`)
          .eq("status", "voided"),
      ),
      fetchAllRows(() =>
        supabase
          .from("zakat_records")
          .select("receipt_number, section")
          .gte("record_date", `${year}-01-01`)
          .lt("record_date", `${Number(year) + 1}-01-01`)
          .eq("status", "voided"),
      ),
      fetchAllRows(() =>
        supabase
          .from("ushr_records")
          .select("receipt_number, section")
          .gte("record_date", `${year}-01-01`)
          .lt("record_date", `${Number(year) + 1}-01-01`)
          .eq("status", "voided"),
      ),
    ]);
    const inSection = (section: string | null | undefined) =>
      effectiveSections.has((section ?? "banat") as SectionId);
    const fees = ((feesData ?? []) as unknown as {
      amount: number;
      fee_month: string;
      students: { section: string } | null;
    }[]).filter((f) => inSection(f.students?.section));
    const expenses = ((expensesData ?? []) as {
      amount: number;
      category: ExpenseCategory;
      expense_date: string;
      section: string;
    }[]).filter((e) => inSection(e.section));
    const donations = ((donationsData ?? []) as {
      amount: number;
      donation_date: string;
      section: string;
    }[]).filter((d) => inSection(d.section));
    const zakatRows = ((zakatData ?? []) as {
      kind: string;
      amount: number;
      record_date: string;
      section: string;
    }[]).filter((r) => inSection(r.section));
    const ushrRows = ((ushrData ?? []) as {
      kind: string;
      amount: number;
      record_date: string;
      section: string;
    }[]).filter((r) => inSection(r.section));
    const voidedNumbers = [
      ...((voidedFeesData ?? []) as unknown as {
        receipt_number: string;
        students: { section: string } | null;
      }[])
        .filter((f) => inSection(f.students?.section))
        .map((f) => f.receipt_number),
      ...((voidedExpensesData ?? []) as {
        voucher_number: string;
        section: string;
      }[])
        .filter((e) => inSection(e.section))
        .map((e) => e.voucher_number),
      ...((voidedDonationsData ?? []) as {
        receipt_number: string;
        section: string;
      }[])
        .filter((d) => inSection(d.section))
        .map((d) => d.receipt_number),
      ...((voidedZakatData ?? []) as {
        receipt_number: string;
        section: string;
      }[])
        .filter((r) => inSection(r.section))
        .map((r) => r.receipt_number),
      ...((voidedUshrData ?? []) as {
        receipt_number: string;
        section: string;
      }[])
        .filter((r) => inSection(r.section))
        .map((r) => r.receipt_number),
    ];
    tableMissing =
      (feesError as { code?: string } | null)?.code === "42P01" ||
      (expensesError as { code?: string } | null)?.code === "42P01" ||
      (donationsError as { code?: string } | null)?.code === "42P01";
    finance = legacyFinanceReport({
      fees,
      donations,
      zakat: zakatRows,
      ushr: ushrRows,
      expenses,
      voidedNumbers,
    });
  }

  const feesTotal = finance.feesTotal;
  const donationsTotal = finance.donationsTotal;
  const zakatNet = finance.zakatReceived;
  const ushrNet = finance.ushrReceived;
  const incomeTotal = feesTotal + donationsTotal + zakatNet + ushrNet;
  const expensesTotal = finance.expensesTotal;
  const balance = incomeTotal - expensesTotal;
  const voidedNumbers = finance.voidedNumbers;

  const monthRows = MONTHS.map((m) => {
    const key = `${year}-${m}`;
    const monthTotals = finance.byMonth.get(key);
    const monthIncome =
      (monthTotals?.fees ?? 0) +
      (monthTotals?.donations ?? 0) +
      (monthTotals?.zakat ?? 0) +
      (monthTotals?.ushr ?? 0);
    const monthExpenses = monthTotals?.expenses ?? 0;
    return {
      key,
      label: formatMonthUrdu(key),
      income: monthIncome,
      expenses: monthExpenses,
      balance: monthIncome - monthExpenses,
    };
  });

  const byCategory = finance.byCategory;
  const categoryRows = EXPENSE_CATEGORIES.filter(
    (c) => (byCategory.get(c) ?? 0) > 0,
  ).sort((a, b) => (byCategory.get(b) ?? 0) - (byCategory.get(a) ?? 0));


  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/reports-hub" />
          <h2>{t(lang, "yearly.title")}</h2>
          <span className="page-count">{year}</span>
          <PrintButton lang={lang} />
        </div>

        {/* پرنٹ والا سرنامہ — مدرسے کا نام، سال، شعبہ */}
        <div className="print-only print-box">
          <h2>{madrasaName}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {t(lang, "yearly.title")} — {year}
            {section !== "all"
              ? ` — ${t(lang, "section." + section)}`
              : ""}
          </p>
        </div>

        <AutoFilterForm className="att-controls no-print">
          <label className="field">
            <span className="field-label">{t(lang, "yearly.year_label")}</span>
            <input
              className="field-input"
              name="year"
              type="text"
              inputMode="numeric"
              dir="ltr"
              min={2000}
              max={2100}
              defaultValue={year}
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
                  {SECTION_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
        </AutoFilterForm>

        <p className="sub">{t(lang, "monthly.section_note")}</p>

        {tableMissing ? (
          <p className="empty-state">{t(lang, "monthly.table_missing")}</p>
        ) : (
          <>
            <h3 className="form-section-title">{t(lang, "yearly.closing_title")}</h3>
            <div className="form-actions no-print">
              <CloseYearButton
                year={year}
                allClosed={closedMonths.size === 12}
                lang={lang}
              />
            </div>

            <h3 className="form-section-title">{t(lang, "monthly.summary_title")}</h3>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "yearly.opening_balance")}</span>
                <span>{t(lang, "common.money", { n: urduNumber(openingBalance) })}</span>
              </div>
              <div className="row">
                <span>{t(lang, "yearly.fees")}</span>
                <span>
                  {t(lang, "common.money", { n: urduNumber(feesTotal) })}
                  {" — "}
                  {t(lang, "monthly.fees_receipts", { n: urduNumber(finance.feesCount) })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "yearly.donations")}</span>
                <span>
                  {t(lang, "common.money", { n: urduNumber(donationsTotal) })}
                  {" — "}
                  {t(lang, "monthly.donations_count", { n: urduNumber(finance.donationsCount) })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "yearly.zakat")}</span>
                <span>{t(lang, "common.money", { n: urduNumber(zakatNet) })}</span>
              </div>
              <div className="row">
                <span>{t(lang, "yearly.ushr")}</span>
                <span>{t(lang, "common.money", { n: urduNumber(ushrNet) })}</span>
              </div>
              <div className="row">
                <span>{t(lang, "yearly.total_income")}</span>
                <span>{t(lang, "common.money", { n: urduNumber(incomeTotal) })}</span>
              </div>
              <div className="row">
                <span>{t(lang, "yearly.total_expenses")}</span>
                <span>
                  {t(lang, "common.money", { n: urduNumber(expensesTotal) })}
                  {" — "}
                  {t(lang, "monthly.expenses_count", { n: urduNumber(finance.expensesCount) })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "yearly.balance")}</span>
                <span>{t(lang, "common.money", { n: urduNumber(balance) })}</span>
              </div>
              <div className="row">
                <span>{t(lang, "yearly.closing_balance")}</span>
                <span>
                  {t(lang, "common.money", { n: urduNumber((openingBalance + balance)) })}
                </span>
              </div>
            </div>

            {voidedNumbers.length > 0 && (
              <>
                <h3 className="form-section-title">{t(lang, "monthly.voided_title")}</h3>
                <p className="sub">{voidedNumbers.join("، ")}</p>
                {finance.voidedTotal > voidedNumbers.length && (
                  <p className="sub">
                    {t(lang, "common.list_capped", {
                      total: finance.voidedTotal,
                      shown: voidedNumbers.length,
                    })}
                  </p>
                )}
                <p className="sub">{t(lang, "monthly.voided_note")}</p>
              </>
            )}

            <h3 className="form-section-title">{t(lang, "yearly.by_month")}</h3>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t(lang, "fees.month")}</th>
                    <th>{t(lang, "yearly.col_income")}</th>
                    <th>{t(lang, "yearly.col_expenses")}</th>
                    <th>{t(lang, "yearly.col_balance")}</th>
                    <th>{t(lang, "col.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {monthRows.map((row) => (
                    <tr key={row.key}>
                      <td>
                        <Link href={`/departments/monthly?month=${row.key}`}>
                          {row.label}
                        </Link>
                      </td>
                      <td>{urduNumber(row.income)}</td>
                      <td>{urduNumber(row.expenses)}</td>
                      <td>{urduNumber(row.balance)}</td>
                      <td>
                        <span
                          className={`badge${closedMonths.has(row.key) ? " badge-withdrawn" : ""}`}
                        >
                          {closedMonths.has(row.key) ? t(lang, "monthly.closed") : t(lang, "monthly.open")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3 className="form-section-title">{t(lang, "monthly.expenses_by_category")}</h3>
            {categoryRows.length === 0 ? (
              <p className="empty-state">{t(lang, "yearly.no_expenses")}</p>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "exp.col_category")}</th>
                      <th>{t(lang, "exp.col_amount")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categoryRows.map((c) => (
                      <tr key={c}>
                        <td>{t(lang, `exp.cat.${c}`)}</td>
                        <td>
                          {t(lang, "common.money", { n: urduNumber((byCategory.get(c) ?? 0)) })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}


          </>
        )}

      </div>
    </div>
  );
}
