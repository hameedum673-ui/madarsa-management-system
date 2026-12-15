/**
 * مرحلہ 80 — تنخواہ پیشگی (سرور صفحہ، صرف ایڈمن)
 * پیشگی دینے کا فارم + فہرست: ہر پیشگی کی رقم، کٹ چکی اور باقی۔
 * میز نہ بنی ہو (SQL 080 نہ چلی ہو) تو صاف پیغام۔
 */
import BackButton from "@/components/BackButton";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyMadrasa } from "@/lib/students";
import { isMadrasaOwner } from "@/lib/approval";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { getSalaryPersons } from "@/app/departments/salaries/people";
import { addSalaryAdvance } from "@/app/departments/salaries/actions";
import AdvanceForm from "@/app/departments/salaries/advances/AdvanceForm";
import AdvanceVoidButton from "@/app/departments/salaries/advances/AdvanceVoidButton";
import {
  advanceRemaining,
  outstandingTotal,
  type SalaryAdvance,
} from "@/lib/salaryAdvance";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function SalaryAdvancesPage() {
  const supabase = await createClient();
  const lang = await getMyLanguage();
  if (!(await isMadrasaOwner(supabase))) {
    redirect("/");
  }
  const mine = await getMyMadrasa(supabase);
  if (!mine) redirect("/login");

  const persons = await getSalaryPersons(supabase, mine.madrasaId);
  const { data, error } = await fetchAllRows(() =>
    supabase
      .from("salary_advances")
      .select("*")
      .eq("madrasa_id", mine.madrasaId)
      .order("advance_date", { ascending: false })
      .order("created_at", { ascending: false }),
  );
  const code = (error as { code?: string } | null)?.code;
  const tableMissing =
    code === "42P01" || code === "PGRST204" || code === "PGRST205";
  const advances = (data ?? []) as SalaryAdvance[];

  const personName = new Map(persons.map((p) => [`${p.type}:${p.id}`, p.name]));
  const outstandingByPerson = new Map<string, number>();
  for (const a of advances) {
    const key = `${a.person_type}:${a.person_id}`;
    outstandingByPerson.set(
      key,
      (outstandingByPerson.get(key) ?? 0) + advanceRemaining(a),
    );
  }
  const personsWithOutstanding = persons.map((p) => ({
    ...p,
    outstanding_advance: outstandingByPerson.get(`${p.type}:${p.id}`) ?? 0,
  }));

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/salaries" />
          <h2>{t(lang, "advance.title")}</h2>
        </div>

        <p className="sub">{t(lang, "advance.note")}</p>

        {tableMissing ? (
          <p className="empty-state">{t(lang, "advance.table_missing")}</p>
        ) : (
          <>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "advance.outstanding_total")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(outstandingTotal(advances)),
                  })}
                </span>
              </div>
            </div>

            {persons.length === 0 ? (
              <p className="empty-state">{t(lang, "salaries.empty_persons")}</p>
            ) : (
              <AdvanceForm
                action={addSalaryAdvance}
                persons={personsWithOutstanding}
                lang={lang}
              />
            )}

            <h3 className="form-section-title">{t(lang, "advance.title")}</h3>
            {advances.length === 0 ? (
              <p className="empty-state">{t(lang, "advance.empty")}</p>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "col.name")}</th>
                      <th>{t(lang, "col.type")}</th>
                      <th>{t(lang, "col.date")}</th>
                      <th>{t(lang, "exp.col_amount")}</th>
                      <th>{t(lang, "advance.col_deducted")}</th>
                      <th>{t(lang, "advance.col_remaining")}</th>
                      <th>{t(lang, "col.status")}</th>
                      <th>{t(lang, "col.action")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {advances.map((a) => (
                      <tr key={a.id}>
                        <td>
                          {personName.get(`${a.person_type}:${a.person_id}`) ??
                            "—"}
                          {a.note ? (
                            <div className="sub">{a.note}</div>
                          ) : null}
                        </td>
                        <td>{t(lang, `salary.person.${a.person_type}`)}</td>
                        <td>{formatDate(a.advance_date)}</td>
                        <td>{urduNumber(a.amount)}</td>
                        <td>{urduNumber(a.deducted_amount)}</td>
                        <td>{urduNumber(advanceRemaining(a))}</td>
                        <td>
                          <span
                            className={`badge${a.status === "voided" ? " badge-withdrawn" : ""}`}
                          >
                            {a.status === "voided"
                              ? t(lang, "salary.status.voided")
                              : advanceRemaining(a) === 0
                                ? t(lang, "advance.col_deducted")
                                : t(lang, "salaries.due")}
                          </span>
                        </td>
                        <td>
                          {a.status === "active" &&
                          a.deducted_amount === 0 ? (
                            <AdvanceVoidButton id={a.id} lang={lang} />
                          ) : (
                            "—"
                          )}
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
