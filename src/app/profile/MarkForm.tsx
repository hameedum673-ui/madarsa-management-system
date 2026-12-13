/**
 * مہتمم کے دستخط / مدرسے کی مہر لگانا (کلائنٹ، 13-12-2026)
 * لوگو والے طریقے پر — تصویر چنیں، خانے میں کاٹیں، محفوظ کریں۔
 * صرف مالک بدل سکتا ہے۔
 */
"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import Cropper, { type Area, type Point } from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";
import { getCroppedImgRect } from "@/lib/cropImage";
import {
  removeMadrasaMark,
  uploadMadrasaMark,
} from "@/app/profile/actions";
import { t, type Lang } from "@/i18n/dictionary";

export default function MarkForm({
  kind,
  imageUrl,
  canManage,
  lang,
}: {
  kind: "signature" | "stamp";
  imageUrl: string | null;
  canManage: boolean;
  lang: Lang;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const croppedAreaPixelsRef = useRef<Area | null>(null);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);

  const titleKey =
    kind === "stamp" ? "profile.stamp_title" : "profile.signature_title";
  const noteKey =
    kind === "stamp" ? "profile.stamp_note" : "profile.signature_note";

  function handlePick(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    setError("");
    setSaved(false);
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError(t(lang, "profile.logo_err_type"));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError(t(lang, "profile.logo_err_size"));
      return;
    }
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    croppedAreaPixelsRef.current = null;
    setImageSrc(URL.createObjectURL(file));
  }

  function handleCancelCrop() {
    if (imageSrc) URL.revokeObjectURL(imageSrc);
    setImageSrc(null);
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleUpload() {
    if (!imageSrc) {
      setError(t(lang, "profile.logo_err_nofile"));
      return;
    }
    setError("");
    setSaved(false);
    setLoading(true);
    try {
      const pixels = croppedAreaPixelsRef.current;
      if (!pixels) throw new Error(t(lang, "profile.logo_err_crop"));
      const croppedFile = await getCroppedImgRect(imageSrc, pixels);
      const formData = new FormData();
      formData.set("mark", croppedFile);
      formData.set("kind", kind);
      formData.set("lang", lang);
      const result = await uploadMadrasaMark(formData);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      handleCancelCrop();
      setSaved(true);
      router.refresh();
    } catch {
      setError(t(lang, "profile.logo_err_upload"));
    } finally {
      setLoading(false);
    }
  }

  async function handleRemove() {
    setError("");
    setSaved(false);
    setLoading(true);
    try {
      const result = await removeMadrasaMark(kind, lang);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError(t(lang, "profile.logo_err_remove"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <h3 className="form-section-title">{t(lang, titleKey)}</h3>
      {imageUrl && !imageSrc ? (
        <img
          className="mark-preview"
          src={imageUrl}
          alt={t(lang, titleKey)}
        />
      ) : null}
      {canManage ? (
        <>
          {imageSrc ? (
            <>
              <div className="crop-wrap">
                <Cropper
                  image={imageSrc}
                  crop={crop}
                  zoom={zoom}
                  aspect={kind === "stamp" ? 1 : 2.5}
                  showGrid={false}
                  onCropChange={setCrop}
                  onCropComplete={(_, croppedAreaPixels) => {
                    croppedAreaPixelsRef.current = croppedAreaPixels;
                  }}
                  onZoomChange={setZoom}
                />
              </div>
              <label className="field" style={{ marginTop: 12 }}>
                <span className="field-label">
                  {t(lang, "profile.logo_zoom")}
                </span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.1}
                  value={zoom}
                  onChange={(ev) => setZoom(Number(ev.target.value))}
                  aria-label={t(lang, "profile.logo_zoom")}
                />
              </label>
            </>
          ) : (
            <div className="form-grid" style={{ marginTop: 12 }}>
              <label className="field">
                <span className="field-label">
                  {t(lang, "profile.mark_pick")}
                </span>
                <input
                  className="field-input"
                  ref={inputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePick}
                />
              </label>
            </div>
          )}
          {error ? <p className="form-error">{error}</p> : null}
          {saved ? (
            <p className="form-note">{t(lang, "profile.mark_saved")}</p>
          ) : null}
          <div className="form-actions">
            {imageSrc ? (
              <>
                <button
                  className="btn-primary"
                  type="button"
                  disabled={loading}
                  onClick={handleUpload}
                >
                  {loading
                    ? t(lang, "common.wait")
                    : t(lang, "profile.mark_apply")}
                </button>
                <button
                  className="btn-ghost"
                  type="button"
                  disabled={loading}
                  onClick={handleCancelCrop}
                >
                  {t(lang, "common.back")}
                </button>
              </>
            ) : imageUrl ? (
              <button
                className="btn-ghost"
                type="button"
                disabled={loading}
                onClick={handleRemove}
              >
                {t(lang, "profile.mark_remove")}
              </button>
            ) : null}
          </div>
          <p className="form-note">{t(lang, noteKey)}</p>
        </>
      ) : (
        <p className="form-note">{t(lang, "profile.logo_owner")}</p>
      )}
    </div>
  );
}
