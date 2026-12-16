/**
 * کم حاضری فہرست (15-12-2026)
 * مہینے بھر کی حاضری فیصد کے حساب سے — سب سے کم اوپر، تاکہ چھوڑنے کے
 * قریب طالب علم وقت پر نظر آئے۔ سرپرست کو WhatsApp کا بٹن بھی ہے۔
 */
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import PrintButton from "@/components/PrintButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { parseLowAttendance } from "@/lib/listTotals";
import { getMyAllowedSections } from "@/lib/permissions";
import { todayInKarachi, type AttendanceStatus } from "@/lib/attendance";
import {
  compareLowAttendance,
  countAttendance,
  type AttendanceCounts,
} from "@/lib/lowAttendance";
import { getMyLanguage } from "@/lib/language";
import {
  getMadrasaNameForMessage,
  lowAttendanceMessage,
  messagePhone,
  whatsappLink,
} from "@/lib/whatsapp";
import { t } from "@/i18n/dictionary";
import { getMyMadrasaAddress } from "@/lib/students";
import { urduMonthYear, urduNumber } from "@/lib/urduFormat";

interface LowStudent {
  id: string;
  name: string;
  father_name: string;
  class_name: string | null;
  guardian_phone: string | null;
  whatsapp_number: string | null;
  counts: AttendanceCounts;
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return urduMonthYear(new Date(Date.UTC(y, m - 1, 1)));
}

export default async function LowAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const sp = await searchParams;
  const month =
    sp.month && /^\d{4}-\d{2}$/.test(sp.month)
      ? sp.month
      : todayInKarachi().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const from = `${month}-01`;
  const to = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);

  const supabase = await createClient();
  const [allowedSections, lang, madrasaName, madrasaAddress] =
    await Promise.all([
      getMyAllowedSections(supabase),
      getMyLanguage(),
      getMadrasaNameForMessage(supabase),
      getMyMadrasaAddress(supabase),
    ]);

  // رفتار (086): مہینے کی گنتی فی طالب علم ایک سوال میں۔ نہ چلے تو
  // نیچے پرانا رستہ (مہینے کی ساری حاضری حصوں میں) چلے گا۔
  const lowRpc = await supabase.rpc("get_low_attendance", {
    p_kind: "students",
    p_from: from,
    p_to: to,
  });
  const lowRows = lowRpc.error ? null : parseLowAttendance(lowRpc.data);

  let students: LowStudent[] = [];
  let attError: unknown = null;
  if (lowRows) {
    students = lowRows
      .map((s) => ({
        id: s.id,
        name: s.name,
        father_name: s.father_name,
        class_name: s.class_name,
        guardian_phone: s.guardian_phone,
        whatsapp_number: s.whatsapp_number,
        counts: s.counts,
      }))
      .filter((s) => s.counts.total > 0)
      .sort((a, b) => compareLowAttendance(a.counts, b.counts));
  } else {
  const { data: attData, error: legacyAttError } = await fetchAllRows(() =>
    supabase
      .from("student_attendance")
      .select("student_id, status")
      .gte("date", from)
      .lt("date", to),
  );
  attError = legacyAttError;

  const byStudent = new Map<string, AttendanceStatus[]>();
  for (const r of (attData ?? []) as {
    student_id: string;
    status: AttendanceStatus;
  }[]) {
    if (!byStudent.has(r.student_id)) byStudent.set(r.student_id, []);
    byStudent.get(r.student_id)!.push(r.status);
  }

  if (byStudent.size > 0) {
    const { data } = await fetchAllRows(() => {
      let query = supabase
        .from("students")
        .select(
          "id, name, father_name, class_name, guardian_phone, whatsapp_number, section",
        )
        .eq("status", "active")
        .in("id", [...byStudent.keys()]);
      if (allowedSections.size < 2) {
        query = query.eq("section", [...allowedSections][0] ?? "__none__");
      }
      return query;
    });
    students = ((data ?? []) as Omit<LowStudent, "counts">[])
      .map((s) => ({ ...s, counts: countAttendance(byStudent.get(s.id)!) }))
      .filter((s) => s.counts.total > 0)
      .sort((a, b) => compareLowAttendance(a.counts, b.counts));
  }
  }

  const num = (n: number) => urduNumber(n);

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/att-students" />
          <h2>{t(lang, "att.low_title")}</h2>
          <span className="page-count">{num(students.length)}</span>
          <span className="spacer" />
          <PrintButton lang={lang} />
        </div>

        <div className="print-only print-sheet-head">
          <h2>{madrasaName}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {t(lang, "att.low_title")} — {month}
          </p>
        </div>

        <AutoFilterForm className="filter-bar no-print">
          <label className="field">
            <span className="field-label">{t(lang, "fee.challan.month")}</span>
            <input
              className="field-input"
              type="month"
              name="month"
              defaultValue={month}
            />
          </label>
        </AutoFilterForm>

        {attError ? (
          <p className="empty-state">{t(lang, "att.load_error")}</p>
        ) : students.length === 0 ? (
          <p className="empty-state">{t(lang, "att.low_empty")}</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "att.low_student")}</th>
                  <th>{t(lang, "att.status.present")}</th>
                  <th>{t(lang, "att.status.absent")}</th>
                  <th>{t(lang, "att.status.leave")}</th>
                  <th>{t(lang, "att.status.sick")}</th>
                  <th>{t(lang, "att.low_percentage")}</th>
                  <th className="no-print">WhatsApp</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => {
                  const pct = Math.round(s.counts.percentage);
                  const link = whatsappLink(
                    messagePhone(s.guardian_phone, s.whatsapp_number),
                    lowAttendanceMessage({
                      madrasaName,
                      studentName: s.name,
                      className: s.class_name ?? "—",
                      monthLabel: monthLabel(month),
                      percentage: pct,
                      absentDays: s.counts.absent,
                    }),
                  );
                  return (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.name}</strong>
                        <div className="muted">
                          {s.father_name} — {s.class_name ?? "—"}
                        </div>
                      </td>
                      <td>{num(s.counts.present)}</td>
                      <td>{num(s.counts.absent)}</td>
                      <td>{num(s.counts.leave)}</td>
                      <td>{num(s.counts.sick)}</td>
                      <td>
                        <span
                          className={
                            pct < 75
                              ? "badge badge-withdrawn"
                              : pct <= 85
                                ? "badge badge-partial"
                                : "badge"
                          }
                        >
                          {num(pct)}٪
                        </span>
                      </td>
                      <td className="no-print">
                        {link ? (
                          <a
                            className="btn-whatsapp"
                            href={link}
                            target="_blank"
                            rel="noreferrer"
                          >
                            WhatsApp
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
