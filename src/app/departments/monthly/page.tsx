/**
 * مرحلہ 17 — ماہانہ حسابات (سرور صفحہ، صرف دیکھنے کے لیے)
 * کوئی نئی میز نہیں — خلاصہ فیس کی رسیدوں (fee_payments) اور اخراجات
 * (expenses) سے بنتا ہے۔ منسوخ رسید اور منسوخ خرچ خلاصے میں نہیں گنے جاتے۔
 * مہینہ چنیں، پھر "دکھائیں" دبائیں۔
 * مرحلہ 39 — پچھلے مہینے کا بقیہ + اختتامی بقیہ + مہینہ بند کرنا۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import PrintButton from "@/components/PrintButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { t } from "@/i18n/dictionary";
import { getMySectionFilter } from "@/lib/permissions";
import { getReportIdentity } from "@/lib/reportIdentity";
import {
  currentMonthInKarachi,
  formatMonthUrdu,
  isValidMonth,
} from "@/lib/fees";
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
} from "@/lib/expenses";
import { getBalanceBefore, isMonthClosed } from "@/lib/monthClosing";
import {
  legacyFinanceReport,
  parseFinanceReport,
  sectionParam,
  type FinanceReport,
} from "@/lib/reportTotals";
import {
  SECTION_IDS,
  SECTION_LABELS,
  type SectionId,
} from "@/lib/students";
import MonthClosingControls from "@/app/departments/monthly/MonthClosingControls";
import { urduNumber } from "@/lib/urduFormat";

/** "2026-11" کا اگلا مہینہ — "2026-12-01" */
function nextMonthStart(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m, 1);
  return d.toISOString().slice(0, 7) + "-01";
}

export default async function MonthlyPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; section?: string }>;
}) {
  const params = await searchParams;
  const rawMonth = params.month ?? currentMonthInKarachi();
  const month = isValidMonth(rawMonth) ? rawMonth : currentMonthInKarachi();

  const supabase = await createClient();
  // شناخت ایک بار — زبان، نام، اجازت والے شعبے، پتہ (1102 درستی)
  const { lang, madrasaNameRaw, allowedSections, madrasaAddress, madrasaId } =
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
        p_from: `${month}-01`,
        p_to: nextMonthStart(month),
        p_fee_by: "fee_month",
        p_section: sectionParam(effectiveSections),
        p_voided: true,
        p_by_month: false,
      });
      if (error) return null;
      return parseFinanceReport(data);
    } catch {
      return null;
    }
  })();

  // مرحلہ 39 — اس مہینے کی بندش + پچھلا بقیہ (میز نہ ہو تو کھلا مانا جاتا ہے)
  // مالی RPC اور بقیے والا RPC الگ الگ ہیں — ایک ناکام ہو تو پرانا
  // رستہ صرف اسی حصے کا چلتا ہے، دوسرے کا نہیں۔
  const [financeRpc, monthClosed, openingBalance] = await Promise.all([
    financeP,
    madrasaId ? isMonthClosed(supabase, madrasaId, month) : false,
    madrasaId ? getBalanceBefore(supabase, month, effectiveSections) : 0,
  ]);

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
          .select("amount, students(section)")
          .eq("fee_month", month)
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("expenses")
          .select("amount, category, section")
          .gte("expense_date", `${month}-01`)
          .lt("expense_date", nextMonthStart(month))
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("donations")
          .select("amount, section")
          .gte("donation_date", `${month}-01`)
          .lt("donation_date", nextMonthStart(month))
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("zakat_records")
          .select("kind, amount, section")
          .gte("record_date", `${month}-01`)
          .lt("record_date", nextMonthStart(month))
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("ushr_records")
          .select("kind, amount, section")
          .gte("record_date", `${month}-01`)
          .lt("record_date", nextMonthStart(month))
          .eq("status", "active"),
      ),
      fetchAllRows(() =>
        supabase
          .from("fee_payments")
          .select("receipt_number, students(section)")
          .eq("fee_month", month)
          .eq("status", "voided"),
      ),
      fetchAllRows(() =>
        supabase
          .from("expenses")
          .select("voucher_number, section")
          .gte("expense_date", `${month}-01`)
          .lt("expense_date", nextMonthStart(month))
          .eq("status", "voided"),
      ),
      fetchAllRows(() =>
        supabase
          .from("donations")
          .select("receipt_number, section")
          .gte("donation_date", `${month}-01`)
          .lt("donation_date", nextMonthStart(month))
          .eq("status", "voided"),
      ),
      fetchAllRows(() =>
        supabase
          .from("zakat_records")
          .select("receipt_number, section")
          .gte("record_date", `${month}-01`)
          .lt("record_date", nextMonthStart(month))
          .eq("status", "voided"),
      ),
      fetchAllRows(() =>
        supabase
          .from("ushr_records")
          .select("receipt_number, section")
          .gte("record_date", `${month}-01`)
          .lt("record_date", nextMonthStart(month))
          .eq("status", "voided"),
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
    const zakatRows = ((zakatData ?? []) as {
      kind: string;
      amount: number;
      section: string;
    }[]).filter((r) => inSection(r.section));
    const ushrRows = ((ushrData ?? []) as {
      kind: string;
      amount: number;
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
  const byCategory = finance.byCategory;
  const categoryRows = EXPENSE_CATEGORIES.filter(
    (c) => (byCategory.get(c) ?? 0) > 0,
  ).sort((a, b) => (byCategory.get(b) ?? 0) - (byCategory.get(a) ?? 0));


  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/reports-hub" />
          <h2>{t(lang, "monthly.title")}</h2>
          <span className="page-count">{formatMonthUrdu(month)}</span>
          <PrintButton lang={lang} />
        </div>

        {/* پرنٹ والا سرنامہ — مدرسے کا نام، مہینہ، شعبہ */}
        <div className="print-only print-box">
          <h2>{madrasaName}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {t(lang, "monthly.title")} — {formatMonthUrdu(month)}
            {section !== "all"
              ? ` — ${t(lang, "section." + section)}`
              : ""}
          </p>
        </div>

        <AutoFilterForm className="att-controls no-print">
          <label className="field">
            <span className="field-label">{t(lang, "fees.month")}</span>
            <input
              className="field-input"
              name="month"
              type="month"
              defaultValue={month}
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
            <h3 className="form-section-title">{t(lang, "monthly.closing_title")}</h3>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "monthly.closing_status")}</span>
                <span>
                  <span
                    className={`badge${monthClosed ? " badge-withdrawn" : ""}`}
                  >
                    {monthClosed ? t(lang, "monthly.closed") : t(lang, "monthly.open")}
                  </span>
                </span>
              </div>
            </div>
            <div className="form-actions no-print">
              <MonthClosingControls month={month} isClosed={monthClosed} lang={lang} />
            </div>

            <h3 className="form-section-title">{t(lang, "monthly.summary_title")}</h3>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "monthly.opening_balance")}</span>
                <span>{t(lang, "common.money", { n: urduNumber(openingBalance) })}</span>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.fees")}</span>
                <span>
                  {t(lang, "common.money", { n: urduNumber(feesTotal) })}
                  {" — "}
                  {t(lang, "monthly.fees_receipts", { n: urduNumber(finance.feesCount) })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.donations")}</span>
                <span>
                  {t(lang, "common.money", { n: urduNumber(donationsTotal) })}
                  {" — "}
                  {t(lang, "monthly.donations_count", { n: urduNumber(finance.donationsCount) })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.zakat")}</span>
                <span>{t(lang, "common.money", { n: urduNumber(zakatNet) })}</span>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.ushr")}</span>
                <span>{t(lang, "common.money", { n: urduNumber(ushrNet) })}</span>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.total_income")}</span>
                <span>{t(lang, "common.money", { n: urduNumber(incomeTotal) })}</span>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.total_expenses")}</span>
                <span>
                  {t(lang, "common.money", { n: urduNumber(expensesTotal) })}
                  {" — "}
                  {t(lang, "monthly.expenses_count", { n: urduNumber(finance.expensesCount) })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.balance")}</span>
                <span>{t(lang, "common.money", { n: urduNumber(balance) })}</span>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.closing_balance")}</span>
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

            <h3 className="form-section-title">{t(lang, "monthly.expenses_by_category")}</h3>
            {categoryRows.length === 0 ? (
              <p className="empty-state">{t(lang, "monthly.no_expenses")}</p>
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


            <div className="form-actions no-print">
              <Link
                className="btn-ghost"
                href={`/departments/income/fees?month=${month}`}
              >
                {t(lang, "monthly.view_income")}
              </Link>
              <Link
                className="btn-ghost"
                href={`/departments/expenses?month=${month}`}
              >
                {t(lang, "monthly.view_expenses")}
              </Link>
            </div>
          </>
        )}

      </div>
    </div>
  );
}
