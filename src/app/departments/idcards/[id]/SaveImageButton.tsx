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
      const g: CanvasRenderingContext2D = ctx;

      // پس منظر — سفید کارڈ
      ctx.fillStyle = WHITE;
      ctx.fillRect(0, 0, W, H);

      // کونوں پر سمندری ترچھی پٹیاں — اوپر بائیں، نیچے دائیں
      const stripeColors = ["#0a4a47", SEA, "#2aa198", SEA, "#0a4a47"];
      function cornerStripes(topLeft: boolean) {
        g.save();
        g.beginPath();
        if (topLeft) {
          g.moveTo(0, 0);
          g.lineTo(230, 0);
          g.lineTo(0, 230);
        } else {
          g.moveTo(W, H);
          g.lineTo(W - 230, H);
          g.lineTo(W, H - 230);
        }
        g.closePath();
        g.clip();
        for (let i = 0; i < stripeColors.length; i++) {
          g.fillStyle = stripeColors[i];
          g.save();
          if (topLeft) {
            g.translate(i * 46, 0);
            g.transform(1, 0, -1, 1, 0, 0);
            g.fillRect(0, 0, 46, 300);
          } else {
            g.translate(W - i * 46, H);
            g.transform(1, 0, -1, 1, 0, 0);
            g.fillRect(-46, -300, 46, 300);
          }
          g.restore();
        }
        g.restore();
      }
      cornerStripes(true);
      cornerStripes(false);

      // سرنامہ — دائیں سے شروع
      const textRight = W - 44;
      ctx.textAlign = "right";
      fitFont(ctx, data.madrasaName, 38, 560, family, 800);
      ctx.fillStyle = SEA_DARK;
      ctx.fillText(data.madrasaName, textRight, 62);
      let headY = 62;
      if (data.madrasaAddress) {
        fitFont(ctx, data.madrasaAddress, 23, 560, family, 400);
        ctx.fillStyle = MUTED;
        ctx.fillText(data.madrasaAddress, textRight, 104);
        headY = 104;
      }
      ctx.font = `700 30px ${family}`;
      ctx.fillStyle = SEA;
      ctx.fillText(t(lang, "idcard.title"), textRight, headY + 48);

      // تصویر — بائیں طرف محراب نما
      const px = 44;
      const py = 196;
      const pw = 190;
      const ph = 248;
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
        ctx.font = `700 96px ${family}`;
        ctx.fillStyle = WHITE;
        ctx.fillText(data.name.trim().charAt(0), px + pw / 2, py + 160);
      }
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 5;
      archPath();
      ctx.stroke();

      // نام + تفصیل — تصویر کے سامنے دائیں طرف
      const rowsRight = textRight;
      const rowsMax = rowsRight - (px + pw + 36);
      ctx.textAlign = "right";
      fitFont(ctx, data.name, 40, rowsMax, family, 800);
      ctx.fillStyle = TEXT;
      ctx.fillText(data.name, rowsRight, 244);

      const rows: [string, string][] = [
        [t(lang, "col.father"), data.fatherName],
        [t(lang, "col.class"), data.className],
        [
          t(lang, "col.dept"),
          `${data.departmentLabel} — ${data.sectionLabel}`,
        ],
        [t(lang, "exam.result.dob"), data.dateOfBirth],
        [t(lang, "idcard.guardian_phone"), data.guardianPhone],
        [t(lang, "col.reg"), data.registrationNumber],
      ];
      let y = 296;
      for (const [label, value] of rows) {
        ctx.textAlign = "right";
        ctx.font = `400 24px ${family}`;
        ctx.fillStyle = MUTED;
        const labelText = `${label}:`;
        ctx.fillText(labelText, rowsRight, y);
        const labelW = Math.max(ctx.measureText(labelText).width, 150);
        fitFont(ctx, value, 25, rowsMax - labelW - 18, family, 700);
        ctx.fillStyle = TEXT;
        ctx.fillText(value, rowsRight - labelW - 16, y);
        y += 42;
      }

      // جاری تاریخ — نیچے
      ctx.textAlign = "left";
      ctx.font = `400 21px ${family}`;
      ctx.fillStyle = MUTED;
      ctx.fillText(
        t(lang, "idcard.issued_date", { date: data.issueDate }),
        44,
        H - 24,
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
