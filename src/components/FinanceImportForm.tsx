/**
 * CSV درآمد (آمدنی/اخراجات) — کلائنٹ فارم
 * فائل اپ لوڈ → پیش نظارہ → تصدیق۔ پیش نظارے تک کچھ محفوظ
 * نہیں ہوتا۔ آمدنی اور اخراجات دونوں صفحے یہی فارم استعمال
 * کرتے ہیں، صرف قسم (kind) بدلتی ہے۔
 */
"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  confirmIncomeImport,
  previewIncomeImport,
  type IncomePreviewResult,
} from "@/app/departments/income/import/actions";
import {
  confirmExpenseImport,
  previewExpenseImport,
  type ExpensePreviewResult,
} from "@/app/departments/expenses/import/actions";
import { t, type Lang } from "@/i18n/dictionary";
import { urduDateShort, urduNumber } from "@/lib/urduFormat";
import { expenseCategoryList } from "@/lib/financeImport";

const VALID_SHOWN = 50;

type Preview =
  | Extract<IncomePreviewResult, { ok: true }>
  | Extract<ExpensePreviewResult, { ok: true }>;

export default function FinanceImportForm({
  lang = "ur",
  kind,
}: {
  lang?: Lang;
  kind: "income" | "expenses";
}) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [summary, setSummary] = useState<{
    added: number;
    skipped: { row: number; reason: string }[];
  } | null>(null);

  const sampleHref =
    kind === "income"
      ? "/income-import-sample.csv"
      : "/expenses-import-sample.csv";
  const backHref =
    kind === "income" ? "/departments/income" : "/departments/expenses";

  async function handlePreview(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setError("");
    setPreview(null);
    setSummary(null);
    const formData = new FormData(ev.currentTarget);
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setError(t(lang, "fin_import.err.no_file"));
      return;
    }
    setLoading(true);
    formData.set("lang", lang);
    const result =
      kind === "income"
        ? await previewIncomeImport(formData)
        : await previewExpenseImport(formData);
    setLoading(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setPreview(result);
  }

  async function handleConfirm() {
    if (!preview) return;
    setError("");
    setLoading(true);
    const formData = new FormData();
    formData.set("lang", lang);
    formData.set("rows", JSON.stringify(preview.valid));
    const result =
      kind === "income"
        ? await confirmIncomeImport(formData)
        : await confirmExpenseImport(formData);
    setLoading(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setSummary({ added: result.added, skipped: result.skipped });
    setPreview(null);
  }

  if (summary) {
    return (
      <div>
        <p className="sub">{t(lang, "fin_import.done")}</p>
        <div className="detail-rows">
          <div className="row">
            <span>{t(lang, "fin_import.added")}</span>
            <strong>{urduNumber(summary.added)}</strong>
          </div>
          <div className="row">
            <span>{t(lang, "fin_import.skipped")}</span>
            <strong>{urduNumber(summary.skipped.length)}</strong>
          </div>
        </div>
        {summary.skipped.length > 0 ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "fin_import.row")}</th>
                  <th>{t(lang, "fin_import.reason")}</th>
                </tr>
              </thead>
              <tbody>
                {summary.skipped.map((s, i) => (
                  <tr key={`${s.row}-${i}`}>
                    <td>{urduNumber(s.row)}</td>
                    <td style={{ whiteSpace: "normal" }}>{s.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="form-actions">
          <Link className="btn-primary" href={backHref}>
            {t(
              lang,
              kind === "income"
                ? "fin_import.back_income"
                : "fin_import.back_expenses",
            )}
          </Link>
        </div>
      </div>
    );
  }

  const hasSalary =
    kind === "expenses" &&
    preview !== null &&
    "hasSalary" in preview &&
    preview.hasSalary;

  return (
    <div>
      <p className="sub">
        {t(
          lang,
          kind === "income"
            ? "fin_import.income.sub"
            : "fin_import.expenses.sub",
        )}
      </p>
      <p className="sub">
        {t(
          lang,
          kind === "income"
            ? "fin_import.income.format"
            : "fin_import.expenses.format",
        )}
      </p>
      {kind === "expenses" ? (
        <p className="sub">
          {t(lang, "fin_import.categories")} {expenseCategoryList()}
        </p>
      ) : null}
      <p>
        <a className="btn-ghost" href={sampleHref} download>
          {t(lang, "fin_import.sample")}
        </a>
      </p>

      <form onSubmit={handlePreview}>
        <div className="form-grid">
          <label className="field">
            <span className="field-label">{t(lang, "fin_import.file")}</span>
            <input
              className="field-input"
              type="file"
              name="file"
              accept=".csv,text/csv"
              required
            />
            <span className="sub">{t(lang, "fin_import.file_hint")}</span>
          </label>
        </div>

        {error && !preview ? <p className="form-error">{error}</p> : null}

        <div className="form-actions">
          <button className="btn-primary" type="submit" disabled={loading}>
            {loading
              ? t(lang, "common.wait")
              : t(lang, "fin_import.preview_btn")}
          </button>
        </div>
      </form>

      {preview ? (
        <div>
          <h3>{t(lang, "fin_import.preview_title")}</h3>
          <p className="form-error">{t(lang, "fin_import.warning")}</p>
          {hasSalary ? (
            <p className="form-error">{t(lang, "expense.form.salary_warn")}</p>
          ) : null}
          <div className="detail-rows">
            <div className="row">
              <span>{t(lang, "fin_import.valid")}</span>
              <strong>{urduNumber(preview.valid.length)}</strong>
            </div>
            <div className="row">
              <span>{t(lang, "fin_import.total")}</span>
              <strong>
                {t(lang, "common.money", {
                  n: urduNumber(preview.totalAmount),
                })}
              </strong>
            </div>
            <div className="row">
              <span>{t(lang, "fin_import.errors")}</span>
              <strong>{urduNumber(preview.errors.length)}</strong>
            </div>
            <div className="row">
              <span>{t(lang, "fin_import.duplicates")}</span>
              <strong>{urduNumber(preview.duplicates.length)}</strong>
            </div>
          </div>

          {preview.valid.length > 0 ? (
            <div>
              <h4>{t(lang, "fin_import.valid")}</h4>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "fin_import.row")}</th>
                      <th>
                        {t(
                          lang,
                          kind === "income"
                            ? "fin_import.type"
                            : "fin_import.category",
                        )}
                      </th>
                      <th>
                        {t(
                          lang,
                          kind === "income"
                            ? "fin_import.name"
                            : "fin_import.title_col",
                        )}
                      </th>
                      <th>{t(lang, "fin_import.amount")}</th>
                      <th>{t(lang, "fin_import.date")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.valid.slice(0, VALID_SHOWN).map((r) => (
                      <tr key={r.row}>
                        <td>{urduNumber(r.row)}</td>
                        <td>
                          {"type" in r
                            ? t(lang, `fin_import.type.${r.type}`)
                            : t(lang, `exp.cat.${r.category}`)}
                        </td>
                        <td>
                          {"studentName" in r && r.studentName
                            ? r.studentName
                            : "name" in r
                              ? r.name
                              : r.title}
                        </td>
                        <td>{urduNumber(r.amount)}</td>
                        <td>{urduDateShort(r.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.valid.length > VALID_SHOWN ? (
                <p className="sub">
                  {t(lang, "fin_import.more", {
                    n: String(preview.valid.length - VALID_SHOWN),
                  })}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="form-error">{t(lang, "fin_import.no_valid")}</p>
          )}

          {preview.errors.length > 0 ? (
            <div>
              <h4>{t(lang, "fin_import.errors")}</h4>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "fin_import.row")}</th>
                      <th>{t(lang, "fin_import.reason")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.errors.map((e) => (
                      <tr key={e.row}>
                        <td>{urduNumber(e.row)}</td>
                        <td style={{ whiteSpace: "normal" }}>{e.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {preview.duplicates.length > 0 ? (
            <div>
              <h4>{t(lang, "fin_import.duplicates")}</h4>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "fin_import.row")}</th>
                      <th>{t(lang, "fin_import.name")}</th>
                      <th>{t(lang, "fin_import.amount")}</th>
                      <th>{t(lang, "fin_import.date")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.duplicates.map((d) => (
                      <tr key={d.row}>
                        <td>{urduNumber(d.row)}</td>
                        <td>{d.name}</td>
                        <td>{urduNumber(d.amount)}</td>
                        <td>{urduDateShort(d.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {error ? <p className="form-error">{error}</p> : null}
          <div className="form-actions">
            <button
              className="btn-primary"
              type="button"
              onClick={handleConfirm}
              disabled={loading || preview.valid.length === 0}
            >
              {loading ? t(lang, "common.wait") : t(lang, "fin_import.confirm")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
