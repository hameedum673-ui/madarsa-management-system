/**
 * شناختی کارڈ تصویر کے طور پر محفوظ کرنے کا بٹن (کلائنٹ)
 * پروفیشنل آڑا کارڈ (13-12-2026) — canvas پر بالکل اسکرین جیسا
 * بنتا ہے: سمندری سرنامہ، سنہری لہر، گول تصویر، اردو/عربی RTL۔
 * اردو میں نستعلیق، عربی میں نسخ خط استعمال ہوتا ہے۔
 */
"use client";

import { useState } from "react";
import { t, type Lang } from "@/i18n/dictionary";

export interface CardImageData {
  madrasaName: string;
  madrasaAddress: string | null;
  photoUrl: string | null;
  name: string;
  fatherName: string;
  registrationNumber: string;
  departmentLabel: string;
  sectionLabel: string;
  className: string;
  dateOfBirth: string;
  guardianPhone: string;
  issueDate: string;
  // اساتذہ/عملہ کارڈ کے لیے — نہ ہوں تو طالب علم والا کارڈ بنتا ہے
  title?: string;
  rows?: [string, string][];
  footLabel?: string;
  footValue?: string;
  fileName?: string;
}

const SEA = "#0e6b66";
const SEA_DARK = "#0a4a47";
const GOLD = "#c19a2e";
const GOLD_BRIGHT = "#e8c85a";
const GOLD_SOFT = "#f3e9cd";
const TEXT = "#182638";
const MUTED = "#5d6f86";
const WHITE = "#ffffff";

function fontFamily(lang: Lang): string {
  return lang === "ar"
    ? '"Noto Naskh Arabic", serif'
    : '"Noto Nastaliq Urdu", "Noto Naskh Arabic", serif';
}

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  size: number,
  maxWidth: number,
  family: string,
  weight = 700,
): void {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > 14 && ctx.measureText(text).width > maxWidth) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${family}`;
  }
}

function loadPhoto(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("photo"));
    img.src = url;
  });
}

export default function SaveImageButton({
  data,
  lang = "ur",
}: {
  data: CardImageData;
  lang?: Lang;
}) {
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setStatus("");
    setSaving(true);
    try {
      try {
        await Promise.race([
          document.fonts.ready,
          new Promise((r) => setTimeout(r, 3000)),
        ]);
      } catch {
        /* فونٹ نہ بھی لوڈ ہوں تو بھی تصویر بنائیں گے */
      }

      const family = fontFamily(lang);
      const scale = 2;
      const W = 860;
      const H = 540;
      const canvas = document.createElement("canvas");
      canvas.width = W * scale;
      canvas.height = H * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas نہیں بنا");
      ctx.scale(scale, scale);
      ctx.direction = "rtl";
      const g: CanvasRenderingContext2D = ctx;

      // پس منظر — سفید کارڈ
      ctx.fillStyle = WHITE;
      ctx.fillRect(0, 0, W, H);

      // اوپر رنگین پٹی — مدرسے کا نام سنہری، عنوان کی گول پٹی
      const headerH = data.madrasaAddress ? 118 : 92;
      const grad = ctx.createLinearGradient(W, 0, 0, headerH);
      grad.addColorStop(0, SEA_DARK);
      grad.addColorStop(1, SEA);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, headerH);
      ctx.textAlign = "right";
      fitFont(ctx, data.madrasaName, 36, 520, family, 800);
      ctx.fillStyle = GOLD_BRIGHT;
      ctx.fillText(data.madrasaName, W - 40, 52);
      if (data.madrasaAddress) {
        fitFont(ctx, data.madrasaAddress, 23, 520, family, 400);
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillText(data.madrasaAddress, W - 40, 94);
      }
      const title = data.title ?? t(lang, "idcard.title");
      ctx.font = `700 24px ${family}`;
      const titleW = ctx.measureText(title).width + 40;
      const pillY = headerH / 2 - 24;
      ctx.fillStyle = "rgba(193,154,46,0.25)";
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(36, pillY, titleW, 48, 24);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = WHITE;
      ctx.fillText(title, 36 + titleW / 2, pillY + 34);

      // تصویر — بائیں طرف محراب نما
      const px = 40;
      const py = headerH + 34;
      const pw = 185;
      const ph = 240;
      function archPath() {
        g.beginPath();
        g.moveTo(px, py + ph);
        g.lineTo(px, py + pw / 2);
        g.arc(px + pw / 2, py + pw / 2, pw / 2, Math.PI, 0);
        g.lineTo(px + pw, py + ph);
        g.closePath();
      }
      ctx.fillStyle = SEA;
      archPath();
      ctx.fill();
      let photoDrawn = false;
      if (data.photoUrl) {
        try {
          const img = await loadPhoto(data.photoUrl);
          const sc = Math.max(pw / img.naturalWidth, ph / img.naturalHeight);
          const dw = img.naturalWidth * sc;
          const dh = img.naturalHeight * sc;
          ctx.save();
          archPath();
          ctx.clip();
          ctx.drawImage(img, px + (pw - dw) / 2, py, dw, dh);
          ctx.restore();
          photoDrawn = true;
        } catch {
          photoDrawn = false;
        }
      }
      if (!photoDrawn) {
        ctx.textAlign = "center";
        ctx.font = `700 92px ${family}`;
        ctx.fillStyle = WHITE;
        ctx.fillText(data.name.trim().charAt(0), px + pw / 2, py + 155);
      }
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 5;
      archPath();
      ctx.stroke();

      // نام + تفصیل — تصویر کے سامنے دائیں طرف
      const rowsRight = W - 40;
      const rowsMax = rowsRight - (px + pw + 34);
      ctx.textAlign = "right";
      fitFont(ctx, data.name, 40, rowsMax, family, 800);
      ctx.fillStyle = SEA_DARK;
      ctx.fillText(data.name, rowsRight, headerH + 72);

      const rows: [string, string][] = data.rows ?? [
        [t(lang, "col.father"), data.fatherName],
        [t(lang, "col.class"), data.className],
        [
          t(lang, "col.dept"),
          `${data.departmentLabel} — ${data.sectionLabel}`,
        ],
        [t(lang, "exam.result.dob"), data.dateOfBirth],
        [t(lang, "idcard.guardian_phone"), data.guardianPhone],
      ];
      let y = headerH + 124;
      for (const [label, value] of rows) {
        ctx.textAlign = "right";
        ctx.font = `400 24px ${family}`;
        ctx.fillStyle = MUTED;
        const labelText = `${label}:`;
        ctx.fillText(labelText, rowsRight, y);
        const labelW = Math.max(ctx.measureText(labelText).width, 170);
        fitFont(ctx, value, 25, rowsMax - labelW - 18, family, 700);
        ctx.fillStyle = TEXT;
        ctx.fillText(value, rowsRight - labelW - 16, y);
        ctx.strokeStyle = "#d5e0ea";
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(px + pw + 34, y + 13);
        ctx.lineTo(rowsRight, y + 13);
        ctx.stroke();
        ctx.setLineDash([]);
        y += 44;
      }

      // نیچے سنہری پٹی — رجسٹریشن نمبر + جاری تاریخ
      ctx.fillStyle = GOLD_SOFT;
      ctx.fillRect(0, H - 52, W, 52);
      ctx.textAlign = "right";
      ctx.font = `400 22px ${family}`;
      ctx.fillStyle = MUTED;
      const regLabel = `${data.footLabel ?? t(lang, "col.reg")}:`;
      ctx.fillText(regLabel, W - 40, H - 18);
      const regLabelW = ctx.measureText(regLabel).width;
      ctx.font = `700 28px ${family}`;
      ctx.fillStyle = SEA_DARK;
      ctx.fillText(data.footValue ?? data.registrationNumber, W - 40 - regLabelW - 12, H - 17);
      ctx.textAlign = "left";
      ctx.font = `400 21px ${family}`;
      ctx.fillStyle = MUTED;
      ctx.fillText(
        t(lang, "idcard.issued_date", { date: data.issueDate }),
        40,
        H - 18,
      );

      // سنہری کنارہ
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, W - 4, H - 4);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) throw new Error("تصویر نہیں بنی");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = data.fileName ?? `id-card-${data.registrationNumber}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setStatus(t(lang, "idcard.saved"));
    } catch {
      setStatus(t(lang, "idcard.save_failed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <button
        className="btn-primary"
        type="button"
        onClick={handleSave}
        disabled={saving}
      >
        {saving ? t(lang, "common.wait") : t(lang, "idcard.save_image")}
      </button>
      {status ? <p className="form-note">{status}</p> : null}
    </div>
  );
}
