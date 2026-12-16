/**
 * آج کے غیر حاضر طلبہ (14-12-2026)
 * غیر حاضر، رخصت اور مریض — جماعت کے حساب سے گروپ، ہر طالب علم کے
 * سامنے سرپرست کو WhatsApp کا بٹن۔ تاریخ بدل کر پرانا دن بھی دیکھ سکتے ہیں۔
 */
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { parseAbsentStudents } from "@/lib/listTotals";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  isValidPastOrTodayDate,
  todayInKarachi,
  type AttendanceStatus,
} from "@/lib/attendance";
import { getMyLanguage } from "@/lib/language";
import {
  absentMessage,
  getMadrasaNameForMessage,
  messagePhone,
  whatsappLink,
} from "@/lib/whatsapp";
import { t } from "@/i18n/dictionary";
import { urduDateLong, urduNumber } from "@/lib/urduFormat";

interface AbsentStudent {
  id: string;
  name: string;
  father_name: string;
  class_name: string | null;
  guardian_phone: string | null;
  whatsapp_number: string | null;
  status: AttendanceStatus;
}


export default async function AbsentStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const sp = await searchParams;
  const date =
    sp.date && isValidPastOrTodayDate(sp.date) ? sp.date : todayInKarachi();
  const supabase = await createClient();
  const [allowedSections, lang, madrasaName] = await Promise.all([
    getMyAllowedSections(supabase),
    getMyLanguage(),
    getMadrasaNameForMessage(supabase),
  ]);

  // رفتار (086): غیر حاضر طلبہ نام سمیت ایک سوال میں۔ نہ چلے تو
  // نیچے پرانا رستہ (حاضری پھر طلبہ) چلے گا۔
  const absentRpc = await supabase.rpc("get_absent_students", {
    p_date: date,
  });
  const absentRows = absentRpc.error
    ? null
    : parseAbsentStudents(absentRpc.data);

  let students: AbsentStudent[] = [];
  let attError: unknown = null;
  if (absentRows) {
    students = absentRows.map((s) => ({
      ...s,
      status: s.status as AttendanceStatus,
    }));
  } else {
  const { data: attData, error: legacyAttError } = await fetchAllRows(() =>
    supabase
      .from("student_attendance")
      .select("student_id, status")
      .eq("date", date)
      .in("status", ["absent", "leave", "sick"]),
  );
  attError = legacyAttError;

  const attRows = (attData ?? []) as {
    student_id: string;
    status: AttendanceStatus;
  }[];
  const statusById = new Map(attRows.map((r) => [r.student_id, r.status]));

  if (attRows.length > 0) {
    const { data } = await fetchAllRows(() => {
      let query = supabase
        .from("students")
        .select(
          "id, name, father_name, class_name, guardian_phone, whatsapp_number, section",
        )
        .in(
          "id",
          attRows.map((r) => r.student_id),
        )
        .order("class_name", { ascending: true })
        .order("name", { ascending: true });
      if (allowedSections.size < 2) {
        query = query.eq("section", [...allowedSections][0] ?? "__none__");
      }
      return query;
    });
    students = ((data ?? []) as Omit<AbsentStudent, "status">[]).map((s) => ({
      ...s,
      status: statusById.get(s.id) ?? "absent",
    }));
  }
  }

  // جماعت کے حساب سے گروپ
  const groups = new Map<string, AbsentStudent[]>();
  for (const s of students) {
    const key = s.class_name ?? "—";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(s);
  }

  const dateLabel = urduDateLong(date);
  const statusLabels: Record<string, string> = {
    absent: t(lang, "att.status.absent"),
    leave: t(lang, "att.status.leave"),
    sick: t(lang, "att.status.sick"),
    present: t(lang, "att.status.present"),
  };

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/att-students" />
          <h2>{t(lang, "att.absent_title")}</h2>
          <span className="page-count">
            {urduNumber(students.length)}
          </span>
        </div>

        <AutoFilterForm className="filter-bar">
          <label className="field">
            <span className="field-label">{t(lang, "att.form.date")}</span>
            <input
              className="field-input"
              type="date"
              name="date"
              defaultValue={date}
              max={todayInKarachi()}
            />
          </label>
        </AutoFilterForm>

        {attError ? (
          <p className="empty-state">{t(lang, "att.load_error")}</p>
        ) : students.length === 0 ? (
          <p className="empty-state">{t(lang, "att.absent_empty")}</p>
        ) : (
          [...groups.entries()].map(([className, list]) => (
            <div key={className}>
              <h3 className="form-section-title">
                {className} ({urduNumber(list.length)})
              </h3>
              <div className="tbl-wrap">
                <table className="tbl">
                  <tbody>
                    {list.map((s) => {
                      const link = whatsappLink(
                        messagePhone(s.guardian_phone, s.whatsapp_number),
                        absentMessage({
                          madrasaName,
                          studentName: s.name,
                          className,
                          date: dateLabel,
                          statusLabel: statusLabels[s.status],
                        }),
                      );
                      return (
                        <tr key={s.id}>
                          <td>
                            <strong>{s.name}</strong>
                            <div className="muted">{s.father_name}</div>
                          </td>
                          <td>{statusLabels[s.status]}</td>
                          <td>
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
            </div>
          ))
        )}
      </div>
    </div>
  );
}
