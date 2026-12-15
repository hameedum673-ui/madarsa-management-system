/**
 * مرحلہ 80 — پیشگی دینے کا فارم (کلائنٹ، صرف ایڈمن)
 */
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { todayInKarachi } from "@/lib/attendance";
import { PAYMENT_METHODS } from "@/lib/fees";
import { t, type Lang } from "@/i18n/dictionary";
import type { SalaryPerson } from "@/lib/salaries";
import { urduNumber } from "@/lib/urduFormat";

type FormAction = (
  formData: FormData,
) => Promise<{ ok: true; id?: string } | { error: string }>;

export default function AdvanceForm({
  action,
  persons,
  lang,
}: {
  action: FormAction;
  persons: SalaryPerson[];
  lang: Lang;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedPerson, setSelectedPerson] = useState("");

  const teachers = persons.filter((p) => p.type === "teacher");
  const staff = persons.filter((p) => p.type === "staff");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const formData = new FormData(e.currentTarget);
    const [personType, personId] = selectedPerson.split(":");
    formData.set("person_type", personType ?? "");
    formData.set("person_id", personId ?? "");
    const res = await action(formData);
    setLoading(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    (e.target as HTMLFormElement).reset();
    setSelectedPerson("");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit}>
      <input type="hidden" name="lang" value={lang} />
      <div className="form-grid">
        <label className="field">
          <span className="field-label">{t(lang, "salary.form.person")}</span>
          <select
            className="field-input"
            value={selectedPerson}
            onChange={(e) => setSelectedPerson(e.target.value)}
            required
          >
            <option value="">{t(lang, "salary.form.pick_placeholder")}</option>
            <optgroup label={t(lang, "salary.group.teachers")}>
              {teachers.map((p) => (
                <option key={p.id} value={`teacher:${p.id}`}>
                  {p.name}
                  {p.outstanding_advance
                    ? ` — ${t(lang, "advance.col_remaining")} ${urduNumber(p.outstanding_advance)}`
                    : ""}
                </option>
              ))}
            </optgroup>
            <optgroup label={t(lang, "salary.group.staff")}>
              {staff.map((p) => (
                <option key={p.id} value={`staff:${p.id}`}>
                  {p.name}
                  {p.outstanding_advance
                    ? ` — ${t(lang, "advance.col_remaining")} ${urduNumber(p.outstanding_advance)}`
                    : ""}
                </option>
              ))}
            </optgroup>
          </select>
        </label>

        <label className="field">
          <span className="field-label">{t(lang, "exp.col_amount")}</span>
          <input
            className="field-input"
            name="amount"
            type="text"
            inputMode="numeric"
            dir="ltr"
            required
            min={1}
            max={10000000}
            placeholder={t(lang, "advance.form.amount_ph")}
          />
        </label>

        <label className="field">
          <span className="field-label">{t(lang, "col.date")}</span>
          <input
            className="field-input"
            name="advance_date"
            type="date"
            required
            defaultValue={todayInKarachi()}
          />
        </label>

        <label className="field">
          <span className="field-label">{t(lang, "fee.form.method")}</span>
          <select className="field-input" name="payment_method" required>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(lang, `fee.method.${m}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="field">
        <span className="field-label">{t(lang, "expense.form.note")}</span>
        <textarea
          className="field-input"
          name="note"
          rows={2}
          maxLength={500}
          placeholder={t(lang, "advance.form.note_ph")}
        />
      </label>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="form-actions">
        <button className="btn-primary" type="submit" disabled={loading}>
          {loading ? t(lang, "common.wait") : t(lang, "advance.add")}
        </button>
      </div>
    </form>
  );
}
