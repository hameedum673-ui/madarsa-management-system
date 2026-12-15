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
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import {
  getMyAllowedSections,
  getMySectionFilter,
} from "@/lib/permissions";
import {
  currentMonthInKarachi,
  formatMonthUrdu,
  isValidMonth,
  PAYMENT_METHODS,
  type PaymentMethod,
} from "@/lib/fees";
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
} from "@/lib/expenses";
import {
  DONATION_KINDS,
  type DonationKind,
} from "@/lib/donations";
import { getBalanceBefore, isMonthClosed } from "@/lib/monthClosing";
import {
  getMyMadrasa,
  getMyMadrasaName,
  getMyMadrasaAddress,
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
  const lang = await getMyLanguage();
  // پرنٹ والے سرنامے کے لیے مدرسے کا نام + اجازت والے شعبے — ایک ساتھ
  const [madrasaNameRaw, allowedSections, madrasaAddress] = await Promise.all([
    getMyMadrasaName(supabase),
    getMyAllowedSections(supabase),
    getMyMadrasaAddress(supabase),
  ]);
  const madrasaName = madrasaNameRaw ?? t(lang, "app.name");
  // مرحلہ 55 — چنا ہوا شعبہ (بنین / بنات / سب)
  const section = getMySectionFilter(allowedSections, params.section);
  const effectiveSections =
    section === "all" ? allowedSections : new Set<SectionId>([section]);

  // رفتار درستی 13-12-2026: دسوں سوال ایک ساتھ — پہلے ایک کے بعد
  // ایک پوچھے جاتے تھے، اسی لیے یہ صفحہ سست تھا۔ حساب ویسا ہی ہے۔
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
        .select("amount, payment_method, students(section)")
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
        .select("amount, kind, section")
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

  const fees = ((feesData ?? []) as unknown as {
    amount: number;
    payment_method: PaymentMethod;
    students: { section: string } | null;
  }[]).filter((f) =>
    effectiveSections.has((f.students?.section ?? "banat") as SectionId),
  );
  const expenses = ((expensesData ?? []) as {
    amount: number;
    category: ExpenseCategory;
    section: string;
  }[]).filter((e) =>
    effectiveSections.has((e.section ?? "banat") as SectionId),
  );
  const donations = ((donationsData ?? []) as {
    amount: number;
    kind: DonationKind;
    section: string;
  }[]).filter((d) =>
    effectiveSections.has((d.section ?? "banat") as SectionId),
  );
  const zakatRows = ((zakatData ?? []) as {
    kind: string;
    amount: number;
    section: string;
  }[]).filter((r) =>
    effectiveSections.has((r.section ?? "banat") as SectionId),
  );
  const ushrRows = ((ushrData ?? []) as {
    kind: string;
    amount: number;
    section: string;
  }[]).filter((r) =>
    effectiveSections.has((r.section ?? "banat") as SectionId),
  );
  const voidedFees = ((voidedFeesData ?? []) as unknown as {
    receipt_number: string;
    students: { section: string } | null;
  }[]).filter((f) =>
    effectiveSections.has((f.students?.section ?? "banat") as SectionId),
  );
  const voidedExpenses = ((voidedExpensesData ?? []) as {
    voucher_number: string;
    section: string;
  }[]).filter((e) =>
    effectiveSections.has((e.section ?? "banat") as SectionId),
  );
  const voidedDonations = ((voidedDonationsData ?? []) as {
    receipt_number: string;
    section: string;
  }[]).filter((d) =>
    effectiveSections.has((d.section ?? "banat") as SectionId),
  );
  const voidedZakat = ((voidedZakatData ?? []) as {
    receipt_number: string;
    section: string;
  }[]).filter((r) =>
    effectiveSections.has((r.section ?? "banat") as SectionId),
  );
  const voidedUshr = ((voidedUshrData ?? []) as {
    receipt_number: string;
    section: string;
  }[]).filter((r) =>
    effectiveSections.has((r.section ?? "banat") as SectionId),
  );
  const voidedNumbers = [
    ...voidedFees.map((f) => f.receipt_number),
    ...voidedExpenses.map((e) => e.voucher_number),
    ...voidedDonations.map((d) => d.receipt_number),
    ...voidedZakat.map((r) => r.receipt_number),
    ...voidedUshr.map((r) => r.receipt_number),
  ].filter(Boolean);
  // مرحلہ 49 — تقسیم ختم: صرف "وصولی" گنی جاتی ہے
  const netOf = (rows: { kind: string; amount: number }[]) =>
    rows
      .filter((r) => r.kind === "received")
      .reduce((sum, r) => sum + (r.amount ?? 0), 0);

  const tableMissing =
    (feesError as { code?: string } | null)?.code === "42P01" ||
    (expensesError as { code?: string } | null)?.code === "42P01" ||
    (donationsError as { code?: string } | null)?.code === "42P01";

  // مرحلہ 39 — اس مہینے کی بندش + پچھلا بقیہ (میز نہ ہو تو کھلا مانا جاتا ہے)
  const mine = await getMyMadrasa(supabase);
  let monthClosed = false;
  let openingBalance = 0;
  if (mine) {
    [monthClosed, openingBalance] = await Promise.all([
      isMonthClosed(supabase, mine.madrasaId, month),
      getBalanceBefore(supabase, month, effectiveSections),
    ]);
  }

  const feesTotal = fees.reduce((sum, f) => sum + (f.amount ?? 0), 0);
  const donationsTotal = donations.reduce(
    (sum, d) => sum + (d.amount ?? 0),
    0,
  );
  const zakatNet = netOf(zakatRows);
  const ushrNet = netOf(ushrRows);
  const incomeTotal = feesTotal + donationsTotal + zakatNet + ushrNet;
  const expensesTotal = expenses.reduce((sum, e) => sum + (e.amount ?? 0), 0);
  const balance = incomeTotal - expensesTotal;

  const byCategory = new Map<ExpenseCategory, number>();
  for (const e of expenses) {
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
  }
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
                  {t(lang, "monthly.fees_receipts", { n: urduNumber(fees.length) })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "monthly.donations")}</span>
                <span>
                  {t(lang, "common.money", { n: urduNumber(donationsTotal) })}
                  {" — "}
                  {t(lang, "monthly.donations_count", { n: urduNumber(donations.length) })}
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
                  {t(lang, "monthly.expenses_count", { n: urduNumber(expenses.length) })}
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
