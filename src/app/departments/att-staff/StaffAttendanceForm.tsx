/**
 * عملے کی حاضری لگانے کا فارم (کلائنٹ)
 * تاریخ اور شعبہ بدلنے سے صفحہ نئے پیرامیٹر کے ساتھ دوبارہ کھلتا ہے۔
 * صرف نشان لگائے گئے عملہ محفوظ ہوتا ہے — باقی بعد میں لگائے جا سکتے ہیں۔
 * (اساتذہ والی حاضری جیسا ہی — صرف عملہ)
 */
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ATTENDANCE_STATUSES,
  type AttendanceStatus,
} from "@/lib/attendance";
import { DEPARTMENT_IDS, SECTION_IDS } from "@/lib/students";
import { t, type Lang } from "@/i18n/dictionary";
import { saveStaffAttendance } from "@/app/departments/att-staff/actions";
import { urduNumber } from "@/lib/urduFormat";

export interface AttendanceStaff {
  id: string;
  name: string;
  father_name: string;
  department: string;
  section: string;
  position: string | null;
}

export default function StaffAttendanceForm({
  staff,
  existing,
  existingTimes,
  date,
  department,
  section,
  allowedSections,
  lang = "ur",
}: {
  staff: AttendanceStaff[];
  existing: Record<string, AttendanceStatus>;
  existingTimes: Record<string, { in: string; out: string }>;
  date: string;
  department: string;
  section: string;
  // اجازت والے شعبے (بنین / بنات)
  allowedSections: string[];
  lang?: Lang;
}) {
  const router = useRouter();
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>(
    existing,
  );
  const [times, setTimes] = useState<
    Record<string, { in: string; out: string }>
  >(existingTimes);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const counts = useMemo(() => {
    const c = { present: 0, absent: 0, leave: 0, sick: 0, unmarked: 0 };
    for (const s of staff) {
      const m = marks[s.id];
      if (!m) c.unmarked += 1;
      else c[m] += 1;
    }
    return c;
  }, [marks, staff]);

  function go(nextDate: string, nextDepartment: string, nextSection: string) {
    router.push(
      `/departments/att-staff?date=${nextDate}&department=${nextDepartment}&section=${nextSection}`,
    );
  }

  function markAllPresent() {
    const all: Record<string, AttendanceStatus> = {};
    for (const s of staff) all[s.id] = "present";
    setMarks(all);
    setSuccess("");
  }

  function clearAll() {
    setMarks({});
    setSuccess("");
  }

  async function handleSave() {
    setError("");
    setSuccess("");
    setLoading(true);
    const formData = new FormData();
    formData.set("date", date);
    formData.set("lang", lang);
    for (const [staffId, status] of Object.entries(marks)) {
      formData.set(`status_${staffId}` , status);
      if (status === "present") {
        const tm = times[staffId];
        if (tm?.in) formData.set(`in_${staffId}` , tm.in);
        if (tm?.out) formData.set(`out_${staffId}`, tm.out);
      }
    }
    const res = await saveStaffAttendance(formData);
    setLoading(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    const s = res.summary;
    setSuccess(
      t(lang, "att.saved", {
        present: s.present,
        absent: s.absent,
        leave: s.leave,
        sick: s.sick,
      }),
    );
    router.refresh();
  }

  return (
    <div>
      <div className="att-controls">
        <label className="field">
          <span className="field-label">{t(lang, "att.form.date")}</span>
          <input
            className="field-input"
            type="date"
            value={date}
            onChange={(e) => {
              if (e.target.value) go(e.target.value, department, section);
            }}
          />
        </label>
        <label className="field">
          <span className="field-label">{t(lang, "col.dept")}</span>
          <select
            className="field-input"
            value={department}
            onChange={(e) => go(date, e.target.value, section)}
          >
            <option value="all">{t(lang, "att.form.all_depts")}</option>
            {DEPARTMENT_IDS.map((d) => (
              <option key={d} value={d}>
                {t(lang, `dept.${d}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">
            {t(lang, "classes.section_filter")}
          </span>
          <select
            className="field-input"
            value={section}
            onChange={(e) => go(date, department, e.target.value)}
          >
            <option value="all">{t(lang, "common.all")}</option>
            {SECTION_IDS.filter((s) => allowedSections.includes(s)).map((s) => (
              <option key={s} value={s}>
                {t(lang, `section.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <span className="spacer" />
        <button
          className="btn-primary"
          type="button"
          onClick={markAllPresent}
          disabled={staff.length === 0}
        >
          {t(lang, "att.form.mark_all")}
        </button>
        <button
          className="btn-ghost"
          type="button"
          onClick={clearAll}
          disabled={staff.length === 0}
        >
          {t(lang, "att.form.clear_all")}
        </button>
      </div>

      <div className="att-summary">
        <span className="att-chip att-chip-present">
          {t(lang, "att.status.present")}: {urduNumber(counts.present)}
        </span>
        <span className="att-chip att-chip-absent">
          {t(lang, "att.status.absent")}: {urduNumber(counts.absent)}
        </span>
        <span className="att-chip att-chip-leave">
          {t(lang, "att.status.leave")}: {urduNumber(counts.leave)}
        </span>
        <span className="att-chip att-chip-sick">
          {t(lang, "att.status.sick")}: {urduNumber(counts.sick)}
        </span>
        <span className="att-chip">
          {t(lang, "att.summary.remaining")}: {urduNumber(counts.unmarked)}
        </span>
      </div>

      {staff.length === 0 ? (
        <p className="empty-state">{t(lang, "att.empty.staff")}</p>
      ) : (
        <div>
          {staff.map((s) => (
            <div className="att-row" key={s.id}>
              <div className="att-name">
                <div>
                  <strong>{s.name}</strong>
                </div>
                <div className="sub">
                  {s.father_name}
                  {s.position ? ` — ${s.position}` : ""}
                  {s.section ? ` — ${t(lang, `section.${s.section}`)}` : ""}
                </div>
              </div>
              <div className="att-btns">
                {ATTENDANCE_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`att-btn${marks[s.id] === st ? ` sel-${st}` : ""}`}
                    onClick={() => {
                      setMarks((prev) => ({ ...prev, [s.id]: st }));
                      setSuccess("");
                    }}
                  >
                    {t(lang, `att.status.${st}`)}
                  </button>
                ))}
              </div>
              {marks[s.id] === "present" ? (
                <div className="att-times">
                  <label className="att-time-field">
                    <span>{t(lang, "att.time.in")}</span>
                    <input
                      type="time"
                      value={times[s.id]?.in ?? ""}
                      onChange={(e) => {
                        setTimes((prev) => ({
                          ...prev,
                          [s.id]: {
                            in: e.target.value,
                            out: prev[s.id]?.out ?? "",
                          },
                        }));
                        setSuccess("");
                      }}
                    />
                  </label>
                  <label className="att-time-field">
                    <span>{t(lang, "att.time.out")}</span>
                    <input
                      type="time"
                      value={times[s.id]?.out ?? ""}
                      onChange={(e) => {
                        setTimes((prev) => ({
                          ...prev,
                          [s.id]: {
                            in: prev[s.id]?.in ?? "",
                            out: e.target.value,
                          },
                        }));
                        setSuccess("");
                      }}
                    />
                  </label>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {error ? <p className="form-error">{error}</p> : null}
      {success ? <p className="att-success">{success}</p> : null}

      <div className="form-actions">
        <button
          className="btn-primary"
          type="button"
          onClick={handleSave}
          disabled={loading || staff.length === 0}
        >
          {loading ? t(lang, "common.wait") : t(lang, "att.save")}
        </button>
      </div>
    </div>
  );
}
