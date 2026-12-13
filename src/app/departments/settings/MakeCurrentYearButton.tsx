/**
 * تعلیمی سال کو موجودہ بنانے کا بٹن (کلائنٹ) — درستی 13-12-2026
 * بدلنے سے پہلے تصدیق لی جاتی ہے؛ کوئی ریکارڈ حذف نہیں ہوتا۔
 */
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { makeAcademicYearCurrent } from "@/app/departments/settings/actions";
import { t, type Lang } from "@/i18n/dictionary";

export default function MakeCurrentYearButton({
  yearId,
  lang,
}: {
  yearId: string;
  lang: Lang;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleMake() {
    setError("");
    setLoading(true);
    const res = await makeAcademicYearCurrent(yearId, lang);
    setLoading(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    setConfirming(false);
    router.refresh();
  }

  if (!confirming) {
    return (
      <button
        className="btn-ghost"
        type="button"
        onClick={() => setConfirming(true)}
      >
        {t(lang, "settings.year.make_current")}
      </button>
    );
  }

  return (
    <span>
      <span className="sub">{t(lang, "settings.year.make_current_confirm")}</span>{" "}
      <button
        className="btn-primary"
        type="button"
        disabled={loading}
        onClick={handleMake}
      >
        {t(lang, "settings.year.make_current_yes")}
      </button>{" "}
      <button
        className="btn-ghost"
        type="button"
        disabled={loading}
        onClick={() => setConfirming(false)}
      >
        {t(lang, "common.cancel")}
      </button>
      {error ? <span className="form-error">{error}</span> : null}
    </span>
  );
}
