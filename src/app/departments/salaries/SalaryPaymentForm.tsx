/**
 * مرحلہ 50 — تنخواہ دینے کا فارم (کلائنٹ)
 * شخص چنتے ہی رقم اس کی مقررہ تنخواہ سے خودکار بھر جاتی ہے — بدلی
 * جا سکتی ہے۔ محفوظ ہونے پر اسی ادائیگی کے تفصیل والے صفحے پر جاتا ہے۔
 */
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { todayInKarachi } from "@/lib/attendance";
import { PAYMENT_METHODS } from "@/lib/fees";
import { t, type Lang } from "@/i18n/dictionary";
import {
  type SalaryPerson,
  type SalaryPersonType,
} from "@/lib/salaries";
import { urduNumber } from "@/lib/urduFormat";
import { parseNumber } from "@/lib/parseNumber";
import {
  HIJRI_MONTHS_AR,
  HIJRI_MONTHS_UR,
  shiftHijriMonth,
} from "@/lib/hijri";

type FormAction = (
  formData: FormData,
) => Promise<{ ok: true; id?: string } | { error: string }>;

export default function SalaryPaymentForm({
  action,
  persons,
  initialPerson,
  initialMonth,
  hijriMode = false,
  initialHijriMonth = "",
  lang,
}: {
  action: FormAction;
  persons: SalaryPerson[];
  initialPerson: string;
  initialMonth: string;
  hijriMode?: boolean;
  initialHijriMonth?: string;
  lang: Lang;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedPerson, setSelectedPerson] = useState(initialPerson);
  const [amount, setAmount] = useState(() => {
    const p = persons.find(
      (x) => `${x.type}:${x.id}` === initialPerson,
    );
    return p?.monthly_salary ? String(p.monthly_salary) : "";
  });
  // مرحلہ 80 — پیشگی کٹوتی: پہلے سے باقی پیشگی اور تنخواہ میں سے کم رقم
  const [deduction, setDeduction] = useState(() => {
    const p = persons.find((x) => `${x.type}:${x.id}` === initialPerson);
    const out = p?.outstanding_advance ?? 0;
    if (!out) return "0";
    return String(Math.min(out, p?.monthly_salary ?? out));
  });
  // مرحلہ 87 — ہجری مہینہ (صرف ہجری حالت میں)
  const [hijriMonth, setHijriMonth] = useState(initialHijriMonth);
  const hijriYear = hijriMonth.slice(0, 4);
  const hijriMonthNo = Number(hijriMonth.slice(5, 7)) || 1;
  const selected = persons.find(
    (x) => `${x.type}:${x.id}` === selectedPerson,
  );
  const outstanding = selected?.outstanding_advance ?? 0;
  const netAmount = Math.max(
    0,
    (parseNumber(amount) || 0) - (parseNumber(deduction) || 0),
  );

  const teachers = persons.filter((p) => p.type === "teacher");
  const staff = persons.filter((p) => p.type === "staff");

  function onPersonChange(value: string) {
    setSelectedPerson(value);
    const p = persons.find((x) => `${x.type}:${x.id}` === value);
    if (p?.monthly_salary) setAmount(String(p.monthly_salary));
    const out = p?.outstanding_advance ?? 0;
    setDeduction(
      out ? String(Math.min(out, p?.monthly_salary ?? out)) : "0",
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const formData = new FormData(e.currentTarget);
    const [personType, personId] = selectedPerson.split(":");
    formData.set("person_type", personType as SalaryPersonType);
    formData.set("person_id", personId);
    const res = await action(formData);
    setLoading(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    router.push(`/departments/salaries/${res.id}`);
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
            onChange={(e) => onPersonChange(e.target.value)}
            required
          >
            <option value="">{t(lang, "salary.form.pick_placeholder")}</option>
            <optgroup label={t(lang, "salary.group.teachers")}>
              {teachers.map((p) => (
                <option key={p.id} value={`teacher:${p.id}`}>
                  {p.name}
                  {p.monthly_salary
                    ? ` — ${t(lang, "salary.form.fixed_amount", { amount: urduNumber(p.monthly_salary) })}`
                    : ` — ${t(lang, "salary.form.fixed_not_set")}`}
                </option>
              ))}
            </optgroup>
            <optgroup label={t(lang, "salary.group.staff")}>
              {staff.map((p) => (
                <option key={p.id} value={`staff:${p.id}`}>
                  {p.name}
                  {p.monthly_salary
                    ? ` — ${t(lang, "salary.form.fixed_amount", { amount: urduNumber(p.monthly_salary) })}`
                    : ` — ${t(lang, "salary.form.fixed_not_set")}`}
                </option>
              ))}
            </optgroup>
          </select>
        </label>

        {hijriMode ? (
          <>
            <input type="hidden" name="hijri_month" value={hijriMonth} />
            <label className="field">
              <span className="field-label">
                {t(lang, "salary.form.hijri_month")}
              </span>
              <select
                className="field-input"
                value={hijriMonthNo}
                onChange={(e) =>
                  setHijriMonth(
                    `${hijriYear}-${String(Number(e.target.value)).padStart(2, "0")}`,
                  )
                }
                required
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
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label="پچھلا مہینہ"
                  onClick={() => setHijriMonth(shiftHijriMonth(hijriMonth, -1))}
                >
                  ‹
                </button>
                <input
                  className="field-input"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={hijriYear}
                  onChange={(e) => {
                    const y = e.target.value.replace(/[^0-9]/g, "").slice(0, 4);
                    setHijriMonth(
                      `${y}-${String(hijriMonthNo).padStart(2, "0")}`,
                    );
                  }}
                  required
                />
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label="اگلا مہینہ"
                  onClick={() => setHijriMonth(shiftHijriMonth(hijriMonth, 1))}
                >
                  ›
                </button>
              </span>
            </label>
          </>
        ) : (
          <label className="field">
            <span className="field-label">{t(lang, "salary.form.month")}</span>
            <input
              className="field-input"
              name="salary_month"
              type="month"
              required
              defaultValue={initialMonth}
            />
          </label>
        )}

        <label className="field">
          <span className="field-label">{t(lang, "fee.form.amount")}</span>
          <input
            className="field-input"
            name="amount"
            type="text"
            inputMode="numeric"
            dir="ltr"
            required
            min={1}
            max={10000000}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={t(lang, "salary.form.amount_ph")}
          />
        </label>

        {outstanding > 0 ? (
          <label className="field">
            <span className="field-label">{t(lang, "advance.deduction")}</span>
            <input
              className="field-input"
              name="advance_deduction"
              type="text"
              inputMode="numeric"
              dir="ltr"
              min={0}
              max={outstanding}
              value={deduction}
              onChange={(e) => setDeduction(e.target.value)}
            />
          </label>
        ) : (
          <input type="hidden" name="advance_deduction" value="0" />
        )}

        <label className="field">
          <span className="field-label">{t(lang, "fee.form.date")}</span>
          <input
            className="field-input"
            name="payment_date"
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
          placeholder={t(lang, "salary.form.note_ph")}
        />
      </label>

      {outstanding > 0 ? (
        <p className="sub">
          {t(lang, "advance.outstanding", {
            amount: urduNumber(outstanding),
          })}
          {" — "}
          {t(lang, "advance.net", {
            amount: urduNumber(netAmount),
          })}
        </p>
      ) : null}
      <p className="sub">{t(lang, "salary.form.voucher_note")}</p>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="form-actions">
        <button className="btn-primary" type="submit" disabled={loading}>
          {loading ? t(lang, "common.wait") : t(lang, "common.save")}
        </button>
        <Link className="btn-ghost" href="/departments/salaries">
          {t(lang, "common.cancel")}
        </Link>
      </div>
    </form>
  );
}
