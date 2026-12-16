/**
 * اساتذہ و عملے کی کم حاضری فہرست (15-12-2026)
 * مہینے بھر کی حاضری فیصد کے حساب سے — سب سے کم اوپر۔
 * اساتذہ اور عملہ دونوں ایک فہرست میں، قسم ساتھ لکھی آتی ہے۔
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
import { t } from "@/i18n/dictionary";
import { getMyMadrasaAddress, getMyMadrasaName } from "@/lib/students";
import { urduNumber } from "@/lib/urduFormat";

interface LowPerson {
  id: string;
  name: string;
  father_name: string;
  position: string | null;
  kind: "teacher" | "staff";
  counts: AttendanceCounts;
}

export default async function LowTeacherAttendancePage({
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
      getMyMadrasaName(supabase),
      getMyMadrasaAddress(supabase),
    ]);

  // رفتار (086): مہینے کی گنتی فی شخص ایک ایک سوال میں۔ نہ چلے تو
  // نیچے پرانا رستہ (مہینے کی ساری حاضری حصوں میں) چلے گا۔
  const [teacherRpc, staffRpc] = await Promise.all([
    supabase.rpc("get_low_attendance", {
      p_kind: "teachers",
      p_from: from,
      p_to: to,
    }),
    supabase.rpc("get_low_attendance", {
      p_kind: "staff",
      p_from: from,
      p_to: to,
    }),
  ]);
  const teacherRows = teacherRpc.error
    ? null
    : parseLowAttendance(teacherRpc.data);
  const staffRows = staffRpc.error
    ? null
    : parseLowAttendance(staffRpc.data);

  let people: LowPerson[] = [];
  let loadError: unknown = null;
  if (teacherRows && staffRows) {
    people = [
      ...teacherRows.map((p) => ({ ...p, kind: "teacher" as const })),
      ...staffRows.map((p) => ({ ...p, kind: "staff" as const })),
    ]
      .filter((p) => p.counts.total > 0)
      .sort((a, b) => compareLowAttendance(a.counts, b.counts));
  } else {

  const [teacherAtt, staffAtt] = await Promise.all([
    fetchAllRows(() =>
      supabase
        .from("teacher_attendance")
        .select("teacher_id, status")
        .gte("date", from)
        .lt("date", to),
    ),
    fetchAllRows(() =>
      supabase
        .from("staff_attendance")
        .select("staff_id, status")
        .gte("date", from)
        .lt("date", to),
    ),
  ]);

  const group = (
    rows: { status: AttendanceStatus }[] | null,
    key: "teacher_id" | "staff_id",
  ) => {
    const map = new Map<string, AttendanceStatus[]>();
    for (const r of (rows ?? []) as Record<string, string>[]) {
      const id = r[key];
      if (!map.has(id)) map.set(id, []);
      map.get(id)!.push(r.status as AttendanceStatus);
    }
    return map;
  };
  const byTeacher = group(teacherAtt.data, "teacher_id");
  const byStaff = group(staffAtt.data, "staff_id");

  const fetchPeople = async (
    table: "teachers" | "staff",
    byId: Map<string, AttendanceStatus[]>,
    kind: "teacher" | "staff",
  ): Promise<LowPerson[]> => {
    if (byId.size === 0) return [];
    const { data } = await fetchAllRows(() => {
      let query = supabase
        .from(table)
        .select("id, name, father_name, position, section")
        .eq("status", "active")
        .in("id", [...byId.keys()]);
      if (allowedSections.size < 2) {
        query = query.eq("section", [...allowedSections][0] ?? "__none__");
      }
      return query;
    });
    return ((data ?? []) as Omit<LowPerson, "counts" | "kind">[]).map(
      (p) => ({
        ...p,
        kind,
        counts: countAttendance(byId.get(p.id)!),
      }),
    );
  };

  const [teachers, staff] = await Promise.all([
    fetchPeople("teachers", byTeacher, "teacher"),
    fetchPeople("staff", byStaff, "staff"),
  ]);
  people = [...teachers, ...staff]
    .filter((p) => p.counts.total > 0)
    .sort((a, b) => compareLowAttendance(a.counts, b.counts));
  loadError = teacherAtt.error && staffAtt.error;
  }

  const num = (n: number) => urduNumber(n);

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/att-teachers" />
          <h2>{t(lang, "att.low_staff_title")}</h2>
          <span className="page-count">{num(people.length)}</span>
          <span className="spacer" />
          <PrintButton lang={lang} />
        </div>

        <div className="print-only print-sheet-head">
          <h2>{madrasaName ?? t(lang, "app.name")}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {t(lang, "att.low_staff_title")} — {month}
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

        {loadError ? (
          <p className="empty-state">{t(lang, "att.load_error")}</p>
        ) : people.length === 0 ? (
          <p className="empty-state">{t(lang, "att.low_empty")}</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "att.low_person")}</th>
                  <th>{t(lang, "att.status.present")}</th>
                  <th>{t(lang, "att.status.absent")}</th>
                  <th>{t(lang, "att.status.leave")}</th>
                  <th>{t(lang, "att.status.sick")}</th>
                  <th>{t(lang, "att.low_percentage")}</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => {
                  const pct = Math.round(p.counts.percentage);
                  return (
                    <tr key={`${p.kind}-${p.id}`}>
                      <td>
                        <strong>{p.name}</strong>
                        <div className="muted">
                          {t(
                            lang,
                            p.kind === "teacher"
                              ? "att.low_teacher"
                              : "att.low_staff",
                          )}
                          {p.position ? ` — ${p.position}` : ""}
                        </div>
                      </td>
                      <td>{num(p.counts.present)}</td>
                      <td>{num(p.counts.absent)}</td>
                      <td>{num(p.counts.leave)}</td>
                      <td>{num(p.counts.sick)}</td>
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
