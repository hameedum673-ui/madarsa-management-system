/**
 * مرحلہ 50 — تنخواہوں کی فہرست (سرور صفحہ، صرف ایڈمن)
 * مہینہ چنیں — ہر فعال استاد/ملازم کی قطار: مقررہ تنخواہ، اس مہینے
 * کی ادا شدہ رقم، حالت (ادا شدہ/بقایا)۔ نیچے ادائیگیوں کی تاریخ۔
 * میز ابھی نہ بنی ہو (migration 028 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyMadrasa } from "@/lib/students";
import { isMadrasaOwner } from "@/lib/approval";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import {
  currentMonthInKarachi,
  formatMonthUrdu,
  isValidMonth,
} from "@/lib/fees";
import { salaryMonthLabel, type SalaryPayment } from "@/lib/salaries";
import { getSalaryCalendar } from "@/lib/salaryCalendar";
import {
  HIJRI_MONTHS_AR,
  HIJRI_MONTHS_UR,
  currentHijriMonth,
  formatHijriMonth,
  isValidHijriMonth,
} from "@/lib/hijri";
import { getSalaryPersons } from "@/app/departments/salaries/people";
import { unpaidSalaries } from "@/lib/unpaidSalary";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function SalariesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; hmonth?: string; hm?: string; hy?: string }>;
}) {
  const params = await searchParams;
  const month = isValidMonth(params.month ?? "")
    ? (params.month as string)
    : currentMonthInKarachi();

  const supabase = await createClient();
  // رفتار: زبان، مالک کی جانچ اور اپنی شناخت ایک ساتھ پوچھیں
  const [lang, owner, mine] = await Promise.all([
    getMyLanguage(),
    // حصہ 4 کی درستگی — تنخواہیں مدرسے کے مالک کے لیے ہیں (سپر ایڈمن ہونا ضروری نہیں)
    isMadrasaOwner(supabase),
    getMyMadrasa(supabase),
  ]);
  if (!owner) {
    redirect("/");
  }
  if (!mine) redirect("/login");

  // رفتار: پہلے ساری ادائیگیاں (سارے مہینے، سارے خانے) منگوائی جاتی
  // تھیں، حالانکہ صفحے کو صرف اس مہینے کی فعال ادائیگیاں اور تاریخ
  // کے تازہ 20 ریکارڈ چاہئیں۔ اب دونوں الگ الگ تنگ سوالوں میں آتے
  // ہیں — ترتیب وہی پرانی (payment_date پھر created_at، نئی پہلے)
  // تاکہ عدد اور قطاریں بالکل وہی رہیں۔ اشخاص اور پیشگی بھی ساتھ ہی۔
  // مرحلہ 87 — تنخواہ کا مہینہ عیسوی یا ہجری (عمومی ریکارڈ کا اختیار)۔
  // SQL 087 نہ چلی ہو تو عیسوی ہی رہے گا، صفحہ پہلے جیسا چلے گا۔
  const [persons, advRes, setting] = await Promise.all([
    getSalaryPersons(supabase, mine.madrasaId),
    fetchAllRows(() =>
      supabase
        .from("salary_advances")
        .select("person_type, person_id, amount, deducted_amount")
        .eq("madrasa_id", mine.madrasaId)
        .eq("status", "active"),
    ),
    getSalaryCalendar(supabase, mine.madrasaId),
  ]);
  const hijriMode = setting.calendar === "hijri";
  // ہجری مہینہ: لنک سے (hmonth=1447-06) یا فلٹر کے دو خانوں سے (hm + hy)
  const hmonthFromFilter =
    params.hy && params.hm
      ? `${params.hy}-${String(Number(params.hm)).padStart(2, "0")}`
      : "";
  const hmonth = isValidHijriMonth(params.hmonth ?? "")
    ? (params.hmonth as string)
    : isValidHijriMonth(hmonthFromFilter)
      ? hmonthFromFilter
      : currentHijriMonth(setting.hijriOffset);
  const monthLabel = hijriMode
    ? formatHijriMonth(hmonth, lang === "ar" ? "ar" : "ur")
    : formatMonthUrdu(month);
  const newHref = hijriMode
    ? `/departments/salaries/new?hmonth=${hmonth}`
    : `/departments/salaries/new?month=${month}`;

  const paymentCols =
    "id, person_type, person_id, salary_month, hijri_month, payment_date, amount, advance_deduction, payment_method, expense_id, status";
  const paymentColsOld =
    "id, person_type, person_id, salary_month, payment_date, amount, advance_deduction, payment_method, expense_id, status";
  const runPaymentQueries = (cols: string) =>
    Promise.all([
      fetchAllRows(() => {
        const q = supabase
          .from("salary_payments")
          .select(cols)
          .eq("status", "active");
        return (hijriMode
          ? q.eq("hijri_month", hmonth)
          : q.eq("salary_month", month)
        )
          .order("payment_date", { ascending: false })
          .order("created_at", { ascending: false });
      }),
      supabase
        .from("salary_payments")
        .select(cols)
        .order("payment_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
  let [monthRes, historyRes] = await runPaymentQueries(paymentCols);
  const colError = monthRes.error ?? historyRes.error;
  if (
    colError &&
    ((colError as { code?: string }).code === "42703" ||
      (colError as { code?: string }).code === "PGRST204")
  ) {
    // SQL 087 نہ چلی ہو تو پرانے خانوں سے — عیسوی فہرست ویسی ہی آئے گی
    [monthRes, historyRes] = await runPaymentQueries(paymentColsOld);
  }
  const error = monthRes.error ?? historyRes.error;
  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";
  const payments = (historyRes.data ?? []) as unknown as SalaryPayment[];

  // اس مہینے کی فعال ادائیگیاں — فی شخص (ترتیب پرانی والی ہی ہے)
  const paidThisMonth = new Map<string, SalaryPayment>();
  for (const p of (monthRes.data ?? []) as unknown as SalaryPayment[]) {
    paidThisMonth.set(`${p.person_type}:${p.person_id}`, p);
  }

  // جڑے ہوئے واؤچروں کے نمبر — صرف دکھائی جانے والی 20 قطاروں کے
  const expenseIds = [...new Set(payments.map((p) => p.expense_id).filter(Boolean))];
  const voucherByExpenseId = new Map<string, string>();
  if (expenseIds.length > 0) {
    const { data: expenseRows } = await supabase
      .from("expenses")
      .select("id, voucher_number")
      .in("id", expenseIds as string[]);
    for (const e of (expenseRows ?? []) as {
      id: string;
      voucher_number: string;
    }[]) {
      voucherByExpenseId.set(e.id, e.voucher_number);
    }
  }

  const personName = new Map(
    persons.map((p) => [`${p.type}:${p.id}`, p.name]),
  );

  // خلاصہ — صرف جن کی مقررہ تنخواہ طے ہے
  const totalFixed = persons.reduce(
    (sum, p) => sum + (p.monthly_salary ?? 0),
    0,
  );
  // مرحلہ 80 — ادا شدہ رقم کٹوتی کے بعد والی ہے
  const totalPaid = [...paidThisMonth.values()].reduce(
    (sum, p) => sum + ((p.amount ?? 0) - (p.advance_deduction ?? 0)),
    0,
  );
  const advRows = advRes.data;
  const advanceByPerson = new Map<string, number>();
  for (const a of (advRows ?? []) as {
    person_type: string;
    person_id: string;
    amount: number;
    deducted_amount: number;
  }[]) {
    const k = `${a.person_type}:${a.person_id}`;
    advanceByPerson.set(
      k,
      (advanceByPerson.get(k) ?? 0) + Math.max(0, a.amount - a.deducted_amount),
    );
  }
  const outstandingAdvance = [...advanceByPerson.values()].reduce(
    (s, n) => s + n,
    0,
  );
  const unpaid = unpaidSalaries(
    persons,
    new Set(paidThisMonth.keys()),
    advanceByPerson,
  );
  const totalRemaining = totalFixed - totalPaid;

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton />
          <h2>{t(lang, "salaries.title")}</h2>
          <span className="spacer" />
          <Link className="btn-ghost" href="/departments/salaries/advances">
            {t(lang, "advance.title")}
          </Link>
          <Link
            className="btn-primary"
            href={newHref}
          >
            {t(lang, "salaries.add")}
          </Link>
        </div>

        <p className="sub">{t(lang, "salaries.admin_note")}</p>

        <div className="detail-rows">
          <div className="row">
            <span>
              {t(lang, "salaries.total_fixed", { month: monthLabel })}
            </span>
            <span>
              {t(lang, "common.money", { n: urduNumber(totalFixed) })}
            </span>
          </div>
          <div className="row">
            <span>{t(lang, "salaries.paid_this_month")}</span>
            <span>
              {t(lang, "common.money", { n: urduNumber(totalPaid) })}
            </span>
          </div>
          {outstandingAdvance > 0 ? (
            <div className="row">
              <span>{t(lang, "advance.outstanding_total")}</span>
              <span>
                {t(lang, "common.money", {
                  n: urduNumber(outstandingAdvance),
                })}
              </span>
            </div>
          ) : null}
          <div className="row">
            <span>{t(lang, "salaries.remaining")}</span>
            <span>
              {t(lang, "common.money", { n: urduNumber(totalRemaining) })}
            </span>
          </div>
        </div>

        {hijriMode ? (
          <AutoFilterForm className="att-controls">
            <label className="field">
              <span className="field-label">
                {t(lang, "salary.form.hijri_month")}
              </span>
              <select
                className="field-input"
                name="hm"
                defaultValue={String(Number(hmonth.slice(5, 7)))}
              >
                {(lang === "ar" ? HIJRI_MONTHS_AR : HIJRI_MONTHS_UR).map(
                  (name, i) => (
                    <option key={name} value={i + 1}>
                      {name}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="field">
              <span className="field-label">
                {t(lang, "salary.form.hijri_year")}
              </span>
              <input
                className="field-input"
                type="text"
                inputMode="numeric"
                dir="ltr"
                name="hy"
                defaultValue={hmonth.slice(0, 4)}
              />
            </label>
          </AutoFilterForm>
        ) : (
          <AutoFilterForm className="att-controls">
            <label className="field">
              <span className="field-label">{t(lang, "fees.month")}</span>
              <input
                className="field-input"
                type="month"
                name="month"
                defaultValue={month}
              />
            </label>
          </AutoFilterForm>
        )}
        <p className="sub">{t(lang, "salaries.month_hint")}</p>

        {tableMissing ? (
          <p className="empty-state">
            {t(lang, "salaries.table_missing")}
          </p>
        ) : persons.length === 0 ? (
          <p className="empty-state">
            {t(lang, "salaries.empty_persons")}
          </p>
        ) : (
          <>
            {unpaid.withSalary > 0 ? (
              unpaid.rows.length === 0 ? (
                <p className="empty-state">
                  <span className="badge">{t(lang, "salaries.all_paid")}</span>
                </p>
              ) : (
                <div className="attention-box">
                  <span className="attention-title">
                    {t(lang, "salaries.unpaid_title", {
                      month: monthLabel,
                      n: unpaid.rows.length,
                    })}
                  </span>
                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>{t(lang, "col.name")}</th>
                          <th>{t(lang, "col.type")}</th>
                          <th>{t(lang, "salaries.col_fixed")}</th>
                          <th>{t(lang, "advance.col_remaining")}</th>
                          <th>{t(lang, "salaries.col_net_payable")}</th>
                          <th>{t(lang, "col.action")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {unpaid.rows.map((r) => (
                          <tr key={`u-${r.type}-${r.id}`}>
                            <td>{r.name}</td>
                            <td>{t(lang, `salary.person.${r.type}`)}</td>
                            <td>{urduNumber(r.salary)}</td>
                            <td>
                              {r.advance > 0
                                ? urduNumber(r.advance)
                                : "—"}
                            </td>
                            <td>
                              <strong>{urduNumber(r.net)}</strong>
                            </td>
                            <td>
                              <Link
                                href={hijriMode ? `/departments/salaries/new?person=${r.type}:${r.id}&hmonth=${hmonth}` : `/departments/salaries/new?person=${r.type}:${r.id}&month=${month}`}
                              >
                                {t(lang, "salaries.pay_link")}
                              </Link>
                            </td>
                          </tr>
                        ))}
                        <tr>
                          <td colSpan={4}>
                            <strong>{t(lang, "salaries.unpaid_total")}</strong>
                          </td>
                          <td>
                            <strong>
                              {urduNumber(unpaid.totalNet)}
                            </strong>
                          </td>
                          <td />
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            ) : null}

            <h3 className="form-section-title">
              {t(lang, "salaries.month_title", { month: monthLabel })}
            </h3>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t(lang, "col.name")}</th>
                    <th>{t(lang, "col.type")}</th>
                    <th>{t(lang, "salaries.col_fixed")}</th>
                    <th>{t(lang, "salary.status.active")}</th>
                    <th>{t(lang, "col.status")}</th>
                    <th>{t(lang, "col.action")}</th>
                  </tr>
                </thead>
                <tbody>
                  {persons.map((p) => {
                    const paid = paidThisMonth.get(`${p.type}:${p.id}`);
                    return (
                      <tr key={`${p.type}-${p.id}`}>
                        <td>{p.name}</td>
                        <td>{t(lang, `salary.person.${p.type}`)}</td>
                        <td>
                          {p.monthly_salary
                            ? t(lang, "common.money", {
                                n: urduNumber(p.monthly_salary),
                              })
                            : t(lang, "salaries.not_set")}
                        </td>
                        <td>
                          {paid
                            ? t(lang, "common.money", {
                                n: urduNumber((
                                  paid.amount - (paid.advance_deduction ?? 0)
                                )),
                              })
                            : "—"}
                        </td>
                        <td>
                          <span
                            className={`badge${paid ? "" : " badge-withdrawn"}`}
                          >
                            {paid
                              ? t(lang, "salary.status.active")
                              : p.monthly_salary
                                ? t(lang, "salaries.due")
                                : t(lang, "salaries.not_set")}
                          </span>
                        </td>
                        <td>
                          {paid ? (
                            <Link href={`/departments/salaries/${paid.id}`}>
                              {t(lang, "exp.col_title")}
                            </Link>
                          ) : (
                            <>
                              <Link
                                href={hijriMode ? `/departments/salaries/new?person=${p.type}:${p.id}&hmonth=${hmonth}` : `/departments/salaries/new?person=${p.type}:${p.id}&month=${month}`}
                              >
                                {t(lang, "salaries.pay_link")}
                              </Link>{" "}
                              ·{" "}
                              <Link
                                href={`/departments/salaries/set?person=${p.type}:${p.id}`}
                              >
                                {t(lang, "salaries.set_link")}
                              </Link>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <h3 className="form-section-title">
              {t(lang, "salaries.history_title")}
            </h3>
            {payments.length === 0 ? (
              <p className="empty-state">{t(lang, "salaries.no_payments")}</p>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "exp.col_voucher")}</th>
                      <th>{t(lang, "col.name")}</th>
                      <th>{t(lang, "fees.month")}</th>
                      <th>{t(lang, "exp.col_amount")}</th>
                      <th>{t(lang, "salaries.col_payment_date")}</th>
                      <th>{t(lang, "col.method")}</th>
                      <th>{t(lang, "col.status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <Link href={`/departments/salaries/${p.id}`}>
                            {p.expense_id
                              ? voucherByExpenseId.get(p.expense_id) ?? "—"
                              : "—"}
                          </Link>
                        </td>
                        <td>
                          <Link href={`/departments/salaries/${p.id}`}>
                            {personName.get(`${p.person_type}:${p.person_id}`) ??
                              "—"}
                          </Link>
                        </td>
                        <td>{salaryMonthLabel(p, lang === "ar" ? "ar" : "ur")}</td>
                        <td>
                          {urduNumber((p.amount - (p.advance_deduction ?? 0)))}
                        </td>
                        <td>{formatDate(p.payment_date)}</td>
                        <td>
                          {t(lang, `fee.method.${p.payment_method}`)}
                        </td>
                        <td>
                          <span
                            className={`badge${p.status === "voided" ? " badge-withdrawn" : ""}`}
                          >
                            {t(lang, `salary.status.${p.status}`)}
                          </span>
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
