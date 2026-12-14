"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Lang } from "@/i18n/dictionary";

export default function DateSheetForm({
  examId,
  subjects,
  existing,
  action,
  lang,
}: {
  examId: string;
  subjects: string[];
  existing: { subject: string; date: string; time: string }[];
  action: (examId: string, formData: FormData) => Promise<{ ok: true } | { error: string }>;
  lang: Lang;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSaved(false);
    setLoading(true);
    const formData = new FormData(e.currentTarget);
    formData.set("lang", lang);
    const res = await action(examId, formData);
    setLoading(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="no-print">
      {subjects.map((subject, i) => {
        const row = existing.find((r) => r.subject === subject);
        return (
          <div className="form-grid" key={subject}>
            <label className="field">
              <span className="field-label">
                {t(lang, "exam.datesheet.subject")}: {subject}
              </span>
              <input
                className="field-input"
                type="date"
                name={`date_${i}`}
                defaultValue={row?.date ?? ""}
              />
            </label>
            <label className="field">
              <span className="field-label">{t(lang, "exam.datesheet.time")}</span>
              <input
                className="field-input"
                type="time"
                name={`time_${i}`}
                defaultValue={row?.time ?? "09:00"}
              />
            </label>
          </div>
        );
      })}
      {error ? <p className="form-error">{error}</p> : null}
      {saved ? <p className="form-note">{t(lang, "exam.datesheet.saved")}</p> : null}
      <div className="form-actions">
        <button className="btn-primary" type="submit" disabled={loading}>
          {loading ? t(lang, "common.wait") : t(lang, "common.save")}
        </button>
      </div>
    </form>
  );
}
