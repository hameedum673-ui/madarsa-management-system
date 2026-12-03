/**
 * تصویر کا خانہ (اختیاری — طالب علم / استاد)
 * گیلری سے بھی لگتی ہے، کیمرے سے بھی: capture نہیں لگایا، اس لیے
 * فون پر چننے والا خانہ کھلتا ہے (کیمرہ / گیلری)۔ تصویر چننے پر
 * فون پر ہی چھوٹی کی جاتی ہے (زیادہ سے زیادہ 512px) تاکہ کمزور
 * نیٹ پر اپلوڈ ہو جائے۔ اصل فائل فارم کے ساتھ نہیں جاتی — چھوٹی
 * کی ہوئی کاپی والد (form) کو دی جاتی ہے، وہ اسے FormData میں ڈالتا ہے۔
 * scope بتاتا ہے کس کی تصویر ہے ("student" / "teacher") — لیبل اسی کے ہوتے ہیں۔
 */
"use client";

import { useRef, useState } from "react";
import { compressPhoto } from "@/lib/photo-client";
import { t, type Lang } from "@/i18n/dictionary";

export default function PhotoField({
  lang = "ur",
  scope = "student",
  existingPhotoUrl = null,
  onPhoto,
  onBusy,
  onRemove,
}: {
  lang?: Lang;
  scope?: "student" | "teacher";
  existingPhotoUrl?: string | null;
  onPhoto: (blob: Blob | null) => void;
  onBusy: (busy: boolean) => void;
  onRemove?: (remove: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removed, setRemoved] = useState(false);

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setRemoved(false);
    onRemove?.(false);
    setBusy(true);
    onBusy(true);
    try {
      const blob = await compressPhoto(file);
      const url = URL.createObjectURL(blob);
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return url;
      });
      onPhoto(blob);
    } catch {
      setError(t(lang, `${scope}.photo.err_upload`));
      onPhoto(null);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }

  function handleRemoveChange(checked: boolean) {
    setRemoved(checked);
    if (checked) {
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return null;
      });
      onPhoto(null);
      if (inputRef.current) inputRef.current.value = "";
    }
    onRemove?.(checked);
  }

  const shownUrl = preview ?? (removed ? null : existingPhotoUrl);

  return (
    <div className="field">
      <span className="field-label">{t(lang, `${scope}.photo.label`)}</span>
      {shownUrl ? (
        <img className="photo-preview" src={shownUrl} alt="" />
      ) : null}
      <div className="photo-field-row">
        <button
          className="btn-ghost"
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
        >
          {busy
            ? t(lang, `${scope}.photo.compressing`)
            : existingPhotoUrl || preview
              ? t(lang, `${scope}.photo.change`)
              : t(lang, `${scope}.photo.choose`)}
        </button>
        {existingPhotoUrl && onRemove ? (
          <label className="photo-remove">
            <input
              type="checkbox"
              checked={removed}
              onChange={(e) => handleRemoveChange(e.target.checked)}
            />{" "}
            {t(lang, `${scope}.photo.remove`)}
          </label>
        ) : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleChange}
        hidden
      />
      <p className="form-note">{t(lang, `${scope}.photo.hint`)}</p>
      {error ? <p className="form-error">{error}</p> : null}
    </div>
  );
}
