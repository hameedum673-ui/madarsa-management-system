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
import {
  currentMonthInKarachi,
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
import { t } from "@/i18n/dictionary";
import { getMyLanguage } from "@/lib/language";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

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
  const lang = await getMyLanguage();
  const today = todayInKarachi();
  const defaultFrom = `${currentMonthInKarachi()}-01`;
  const rawFrom = params.from ?? defaultFrom;
  const rawTo = params.to ?? today;
  const from = isValidDate(rawFrom) && rawFrom <= today ? rawFrom : defaultFrom;
  const to = isValidDate(rawTo) && rawTo <= today && rawTo >= from ? rawTo : today;

  const supabase = await createClient();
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

  // رفتار درستی 13-12-2026: پانچوں سوال ایک ساتھ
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
        .select("amount, payment_method, students(section)")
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
        .select("amount, kind, section")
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
  const zakat = ((zakatData ?? []) as {
    amount: number;
    kind: "received" | "distributed";
    section: string;
  }[]).filter((r) =>
    effectiveSections.has((r.section ?? "banat") as SectionId),
  );
  const ushr = ((ushrData ?? []) as {
    amount: number;
    kind: "received" | "distributed";
    section: string;
  }[]).filter((r) =>
    effectiveSections.has((r.section ?? "banat") as SectionId),
  );

  const tableMissing =
    (feesError as { code?: string } | null)?.code === "42P01" ||
    (expensesError as { code?: string } | null)?.code === "42P01" ||
    (donationsError as { code?: string } | null)?.code === "42P01" ||
    (zakatError as { code?: string } | null)?.code === "42P01";

  const feesTotal = fees.reduce((sum, f) => sum + (f.amount ?? 0), 0);
  const donationsTotal = donations.reduce(
    (sum, d) => sum + (d.amount ?? 0),
    0,
  );
  // مرحلہ 49 — تقسیم ختم: صرف "وصولی" گنی جاتی ہے
  const zakatReceived = zakat
    .filter((z) => z.kind === "received")
    .reduce((sum, z) => sum + (z.amount ?? 0), 0);
  const ushrReceived = ushr
    .filter((u) => u.kind === "received")
    .reduce((sum, u) => sum + (u.amount ?? 0), 0);
  const incomeTotal =
    feesTotal + donationsTotal + zakatReceived + ushrReceived;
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
                  {urduNumber(fees.length)}{" "}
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
                  {urduNumber(donations.length)}{" "}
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
                  {urduNumber(expenses.length)}{" "}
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
