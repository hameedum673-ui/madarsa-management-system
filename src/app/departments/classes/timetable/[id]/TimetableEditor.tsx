"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Lang } from "@/i18n/dictionary";
import type { TimetableData } from "@/lib/timetable";

export default function TimetableEditor({
  id,
  initialName,
  initialData,
  teachers,
  saveAction,
  deleteAction,
  lang,
}: {
  id: string;
  initialName: string;
  initialData: TimetableData;
  teachers: string[];
  saveAction: (
    id: string,
    name: string,
    data: TimetableData,
    lang: Lang,
  ) => Promise<{ ok: true } | { error: string }>;
  deleteAction: (id: string, lang: Lang) => Promise<{ ok: true } | { error: string }>;
  lang: Lang;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [data, setData] = useState<TimetableData>(initialData);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);

  function setCell(p: number, c: number, field: "teacher" | "book", value: string) {
    setData((d) => ({
      ...d,
      cells: {
        ...d.cells,
        [`${p}_${c}`]: { ...(d.cells[`${p}_${c}`] ?? { teacher: "", book: "" }), [field]: value },
      },
    }));
  }
  function setPeriod(p: number, field: "label" | "from" | "to", value: string) {
    setData((d) => ({
      ...d,
      periods: d.periods.map((row, i) => (i === p ? { ...row, [field]: value } : row)),
    }));
  }
  function addPeriod(isBreak: boolean) {
    setData((d) => ({
      ...d,
      periods: [
        ...d.periods,
        { label: isBreak ? t(lang, "timetable.break") : "", from: "", to: "", isBreak },
      ],
    }));
  }
  function removeLast() {
    setData((d) => ({ ...d, periods: d.periods.slice(0, -1) }));
  }
  // وقفہ مطلق ہے — کہیں بھی لگائیں، کہیں سے بھی ہٹائیں (14-12-2026)
  function insertAfter(p: number, isBreak: boolean) {
    setData((d) => {
      const periods = [...d.periods];
      periods.splice(p + 1, 0, {
        label: isBreak ? t(lang, "timetable.break") : "",
        from: "",
        to: "",
        isBreak,
      });
      const cells: typeof d.cells = {};
      for (const [key, cell] of Object.entries(d.cells)) {
        const [pi, ci] = key.split("_").map(Number);
        cells[`${pi > p ? pi + 1 : pi}_${ci}`] = cell;
      }
      return { ...d, periods, cells };
    });
  }
  function removeRow(p: number) {
    setData((d) => {
      const periods = d.periods.filter((_, i) => i !== p);
      const cells: typeof d.cells = {};
      for (const [key, cell] of Object.entries(d.cells)) {
        const [pi, ci] = key.split("_").map(Number);
        if (pi === p) continue;
        cells[`${pi > p ? pi - 1 : pi}_${ci}`] = cell;
      }
      return { ...d, periods, cells };
    });
  }

  async function handleSave() {
    setError("");
    setSaved(false);
    setLoading(true);
    const res = await saveAction(id, name, data, lang);
    setLoading(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  async function handleDelete() {
    if (!window.confirm(t(lang, "timetable.delete") + "؟")) return;
    const res = await deleteAction(id, lang);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    router.push("/departments/classes/timetable");
  }

  return (
    <div className="no-print">
      <div className="form-grid">
        <label className="field">
          <span className="field-label">{t(lang, "timetable.name")}</span>
          <input
            className="field-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      </div>

      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t(lang, "timetable.period")}</th>
              {data.classes.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.periods.map((period, p) => (
              <tr key={p}>
                <td>
                  <input
                    className="field-input"
                    value={period.label}
                    onChange={(e) => setPeriod(p, "label", e.target.value)}
                    placeholder={t(lang, "timetable.period")}
                  />
                  <input
                    className="field-input"
                    type="time"
                    value={period.from}
                    onChange={(e) => setPeriod(p, "from", e.target.value)}
                  />
                  <input
                    className="field-input"
                    type="time"
                    value={period.to}
                    onChange={(e) => setPeriod(p, "to", e.target.value)}
                  />
                  <button
                    className="btn-ghost"
                    type="button"
                    onClick={() => insertAfter(p, true)}
                  >
                    {t(lang, "timetable.break_after")}
                  </button>
                  <button
                    className="btn-ghost"
                    type="button"
                    onClick={() => insertAfter(p, false)}
                  >
                    {t(lang, "timetable.period_after")}
                  </button>
                  <button
                    className="btn-ghost"
                    type="button"
                    onClick={() => removeRow(p)}
                  >
                    {t(lang, "timetable.remove_row")}
                  </button>
                </td>
                {period.isBreak ? (
                  <td colSpan={Math.max(data.classes.length, 1)}>
                    <strong>{t(lang, "timetable.break")}</strong>
                  </td>
                ) : (
                  data.classes.map((_, c) => {
                    const cell = data.cells[`${p}_${c}`] ?? { teacher: "", book: "" };
                    return (
                      <td key={c}>
                        <select
                          className="field-input"
                          value={cell.teacher}
                          onChange={(e) => setCell(p, c, "teacher", e.target.value)}
                        >
                          <option value="">{t(lang, "timetable.teacher")}</option>
                          {teachers.map((teacher) => (
                            <option key={teacher} value={teacher}>
                              {teacher}
                            </option>
                          ))}
                          {cell.teacher && !teachers.includes(cell.teacher) ? (
                            <option value={cell.teacher}>{cell.teacher}</option>
                          ) : null}
                        </select>
                        <input
                          className="field-input"
                          value={cell.book}
                          onChange={(e) => setCell(p, c, "book", e.target.value)}
                          placeholder={t(lang, "timetable.book")}
                        />
                      </td>
                    );
                  })
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="form-actions">
        <button className="btn-ghost" type="button" onClick={() => addPeriod(false)}>
          {t(lang, "timetable.add_period")}
        </button>
        <button className="btn-ghost" type="button" onClick={() => addPeriod(true)}>
          {t(lang, "timetable.add_break")}
        </button>
        <button className="btn-ghost" type="button" onClick={removeLast}>
          {t(lang, "timetable.remove_period")}
        </button>
      </div>

      {error ? <p className="form-error">{error}</p> : null}
      {saved ? <p className="form-note">{t(lang, "timetable.saved")}</p> : null}

      <div className="form-actions">
        <button className="btn-primary" type="button" onClick={handleSave} disabled={loading}>
          {loading ? t(lang, "common.wait") : t(lang, "common.save")}
        </button>
        <button className="btn-danger" type="button" onClick={handleDelete}>
          {t(lang, "timetable.delete")}
        </button>
      </div>
    </div>
  );
}
