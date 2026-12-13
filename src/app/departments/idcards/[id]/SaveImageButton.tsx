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

      // پس منظر + گول کنارے
      ctx.fillStyle = WHITE;
      ctx.fillRect(0, 0, W, H);

      // سرنامہ — سمندری رنگ کی تدریج
      const grad = ctx.createLinearGradient(W, 0, 0, 170);
      grad.addColorStop(0, SEA_DARK);
      grad.addColorStop(1, SEA);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, 168);
      // سنہری لہر کی لکیر + سفید لہر
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.ellipse(W / 2, 196, W * 0.62, 34, 0, Math.PI, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(W / 2, 196, W * 0.62, 34, 0, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();

      ctx.textAlign = "center";
      fitFont(ctx, data.madrasaName, 36, W - 80, family, 700);
      ctx.fillStyle = GOLD_BRIGHT;
      ctx.fillText(data.madrasaName, W / 2, 54);
      let headY = 54;
      if (data.madrasaAddress) {
        fitFont(ctx, data.madrasaAddress, 22, W - 80, family, 400);
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillText(data.madrasaAddress, W / 2, 98);
        headY = 98;
      }
      // شناختی کارڈ کی گول پٹی
      const title = t(lang, "idcard.title");
      ctx.font = `700 23px ${family}`;
      const titleW = ctx.measureText(title).width + 44;
      const pillY = headY + 16;
      ctx.fillStyle = "rgba(193,154,46,0.25)";
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(W / 2 - titleW / 2, pillY, titleW, 44, 22);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = WHITE;
      ctx.fillText(title, W / 2, pillY + 32);

      // گول تصویر — دائیں طرف (RTL شروع)
      const cx = W - 118;
      const cy = 338;
      const r = 80;
      ctx.fillStyle = "#e6f2f1";
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 2 * Math.PI);
      ctx.fill();
      let photoDrawn = false;
      if (data.photoUrl) {
        try {
          const img = await loadPhoto(data.photoUrl);
          const s = Math.max((r * 2) / img.naturalWidth, (r * 2) / img.naturalHeight);
          const dw = img.naturalWidth * s;
          const dh = img.naturalHeight * s;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, 2 * Math.PI);
          ctx.clip();
          // سر نہ کٹے — اوپر سے ملائیں
          ctx.drawImage(img, cx - dw / 2, cy - r, dw, dh);
          ctx.restore();
          photoDrawn = true;
        } catch {
          photoDrawn = false;
        }
      }
      if (!photoDrawn) {
        ctx.textAlign = "center";
        ctx.font = `700 72px ${family}`;
        ctx.fillStyle = SEA_DARK;
        ctx.fillText(data.name.trim().charAt(0), cx, cy + 26);
      }
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 2 * Math.PI);
      ctx.stroke();

      // نام + تفصیل — دائیں سے شروع، تصویر کے بائیں
      const textRight = W - 228;
      const textMax = textRight - 36;
      ctx.textAlign = "right";
      fitFont(ctx, data.name, 36, textMax, family, 700);
      ctx.fillStyle = SEA_DARK;
      ctx.fillText(data.name, textRight, 252);

      const rows: [string, string][] = [
        [t(lang, "col.father"), data.fatherName],
        [t(lang, "col.class"), data.className],
        [
          t(lang, "col.dept"),
          `${data.departmentLabel} — ${data.sectionLabel}`,
        ],
        [t(lang, "exam.result.dob"), data.dateOfBirth],
        [t(lang, "idcard.guardian_phone"), data.guardianPhone],
      ];
      let y = 306;
      for (const [label, value] of rows) {
        ctx.textAlign = "right";
        ctx.font = `400 23px ${family}`;
        ctx.fillStyle = MUTED;
        const labelText = `${label}:`;
        ctx.fillText(labelText, textRight, y);
        const labelW = ctx.measureText(labelText).width;
        fitFont(ctx, value, 24, textMax - labelW - 24, family, 700);
        ctx.textAlign = "left";
        ctx.fillStyle = TEXT;
        ctx.fillText(value, 40, y);
        ctx.strokeStyle = "#d5e0ea";
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(40, y + 13);
        ctx.lineTo(textRight, y + 13);
        ctx.stroke();
        ctx.setLineDash([]);
        y += 40;
      }

      // نیچے والی پٹی — رجسٹریشن نمبر + جاری تاریخ
      ctx.fillStyle = GOLD_SOFT;
      ctx.fillRect(0, H - 52, W, 52);
      ctx.textAlign = "right";
      ctx.font = `400 24px ${family}`;
      ctx.fillStyle = MUTED;
      const regLabel = `${t(lang, "col.reg")}:`;
      ctx.fillText(regLabel, W - 28, H - 18);
      const regLabelW = ctx.measureText(regLabel).width;
      ctx.font = `700 30px ${family}`;
      ctx.fillStyle = SEA_DARK;
      ctx.fillText(data.registrationNumber, W - 28 - regLabelW - 12, H - 17);
      ctx.textAlign = "left";
      ctx.font = `400 23px ${family}`;
      ctx.fillStyle = MUTED;
      ctx.fillText(
        t(lang, "idcard.issued_date", { date: data.issueDate }),
        28,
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
      a.download = `id-card-${data.registrationNumber}.png`;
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
