/**
 * استاد کی تاریخ — تفصیل والے صفحے کے حصے
 * 1) حاضری کی تاریخ: مہینے کے حساب سے گنتی + کل خلاصہ + فیصد
 * 2) تنخواہوں کی تاریخ: صرف مالک کے لیے (showSalaries) — مہینہ، رقم،
 *    طریقہ، تاریخ، حالت؛ کالعدم (voided) الگ نشان کے ساتھ۔
 */
import { formatMonthUrdu } from "@/lib/fees";
import { salaryMonthLabel } from "@/lib/salaries";
import {
  formatAttendanceTime,
  type TeacherAttendanceHistory,
} from "@/lib/attendance";
import { t, type Lang } from "@/i18n/dictionary";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

export interface SalaryHistoryRow {
  salary_month: string;
  hijri_month?: string | null;
  payment_date: string;
  amount: number;
  advance_deduction?: number;
  payment_method: string;
  status: string;
}

function formatDate(value: string): string {
  return urduDateFromDate(new Date(value + "T00:00:00"));
}

export default function TeacherHistory({
  lang,
  att,
  salaries,
  showSalaries,
}: {
  lang: Lang;
  att: TeacherAttendanceHistory;
  salaries: SalaryHistoryRow[];
  showSalaries: boolean;
}) {
  return (
    <>
      <h3 className="form-section-title">
        {t(lang, "teacher.history.att_title")}
      </h3>
      {att.total === 0 ? (
        <p className="sub">{t(lang, "teacher.history.att_none")}</p>
      ) : (
        <>
          <div className="detail-rows">
            <div className="row">
              <span>{t(lang, "att.report.total")}</span>
              <span>{urduNumber(att.total)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "att.status.present")}</span>
              <span>{urduNumber(att.present)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "att.status.absent")}</span>
              <span>{urduNumber(att.absent)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "att.status.leave")}</span>
              <span>{urduNumber(att.leave)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "att.status.sick")}</span>
              <span>{urduNumber(att.sick)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "teacher.history.percentage")}</span>
              <span>{att.percentage.toFixed(1)}%</span>
            </div>
          </div>
          <div className="tbl-wrap" style={{ marginTop: 12 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "teacher.history.month")}</th>
                  <th>{t(lang, "att.status.present")}</th>
                  <th>{t(lang, "att.status.absent")}</th>
                  <th>{t(lang, "att.status.leave")}</th>
                  <th>{t(lang, "att.status.sick")}</th>
                  <th>{t(lang, "att.report.total")}</th>
                </tr>
              </thead>
              <tbody>
                {att.months.map((m) => (
                  <tr key={m.month}>
                    <td>{formatMonthUrdu(m.month)}</td>
                    <td>{urduNumber(m.present)}</td>
                    <td>{urduNumber(m.absent)}</td>
                    <td>{urduNumber(m.leave)}</td>
                    <td>{urduNumber(m.sick)}</td>
                    <td>{urduNumber(m.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {att.recent.some((d) => d.check_in || d.check_out) ? (
            <>
              <h3 className="form-section-title">
                {t(lang, "att.time.recent")}
              </h3>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "att.form.date")}</th>
                      <th>{t(lang, "col.status")}</th>
                      <th>{t(lang, "att.time.in")}</th>
                      <th>{t(lang, "att.time.out")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {att.recent.map((d) => (
                      <tr key={d.date}>
                        <td>{formatDate(d.date)}</td>
                        <td>{t(lang, `att.status.${d.status}`)}</td>
                        <td>
                          {formatAttendanceTime(
                            d.check_in,
                            lang === "ar" ? "ar" : "ur",
                          )}
                        </td>
                        <td>
                          {formatAttendanceTime(
                            d.check_out,
                            lang === "ar" ? "ar" : "ur",
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </>
      )}

      {showSalaries ? (
        <>
          <h3 className="form-section-title">
            {t(lang, "teacher.history.sal_title")}
          </h3>
          {salaries.length === 0 ? (
            <p className="sub">{t(lang, "teacher.history.sal_none")}</p>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t(lang, "teacher.history.month")}</th>
                    <th>{t(lang, "teacher.history.amount")}</th>
                    <th>{t(lang, "fee.method_label")}</th>
                    <th>{t(lang, "teacher.history.pay_date")}</th>
                    <th>{t(lang, "col.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {salaries.map((s) => (
                    <tr key={`${s.hijri_month ?? s.salary_month}-${s.payment_date}`}>
                      <td>{salaryMonthLabel(s, lang === "ar" ? "ar" : "ur")}</td>
                      <td>
                        {t(lang, "common.money", {
                          n: urduNumber((s.amount - (s.advance_deduction ?? 0))),
                        })}
                      </td>
                      <td>{t(lang, `fee.method.${s.payment_method}`)}</td>
                      <td>{formatDate(s.payment_date)}</td>
                      <td>
                        <span
                          className={`badge${s.status === "voided" ? " badge-withdrawn" : ""}`}
                        >
                          {t(lang, `salary.status.${s.status}`)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </>
  );
}
