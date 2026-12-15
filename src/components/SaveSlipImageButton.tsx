/**
 * مرحلہ 40 — کسی بھی پرچی (واؤچر / رسید / اندراج) کو تصویر کے طور پر
 * محفوظ کرنے کا مشترکہ بٹن (کلائنٹ)
 * فیس کی رسید والے طریقے پر — پرچی کو canvas پر کھینچ کر PNG بنایا
 * جاتا ہے، اس لیے کوئی PDF نہیں بنتا۔ اردو لکھائی canvas کی اپنی
 * لکھائی سے بنتی ہے، اس لیے حروف ویسے ہی جڑتے ہیں جیسے اسکرین پر
 * نظر آتے ہیں۔ فون پر ڈاؤن لوڈ ہونے والی تصویر گیلری میں Downloads
 * میں نظر آتی ہے (ویب سائٹ براہِ راست گیلری میں نہیں ڈال سکتی)۔
 * ہر صفحہ اپنی قطاریں خود بنا کر دیتا ہے — یہ حصہ صرف تصویر بناتا ہے۔
 */
"use client";

import { useState } from "react";
import { t, type Lang } from "@/i18n/dictionary";

export interface SlipImageData {
  madrasaName: string;
  /** اپنے مدرسے کا پتہ (عمومی ریکارڈ سے) — نہ ہو تو لائن نہیں بنتی */
  madrasaAddress: string | null;
  /** تصویر کے اوپر والا عنوان — مثلاً "خرچ کا واؤچر" */
  title: string;
  /** نمبر والی پٹی کا لیبل — مثلاً "واؤچر نمبر" */
  numberLabel: string;
  /** نمبر والی پٹی کی قیمت — مثلاً "V-0001" */
  numberValue: string;
  /** تفصیل کی سطریں [لیبل، قیمت] — نمبر اس میں نہیں آتا، وہ پٹی میں ہے */
  rows: [string, string][];
  /** ڈاؤن لوڈ ہونے والی فائل کا نام — مثلاً "voucher-V-0001.png" */
  filename: string;
  signatureUrl?: string | null;
  stampUrl?: string | null;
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
  while (s > 12 && ctx.measureText(text).width > maxWidth) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${family}`;
  }
}

function loadMark(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("mark"));
    img.src = url;
  });
}

export default function SaveSlipImageButton({
  data,
  lang = "ur",
}: {
  data: SlipImageData;
  lang?: Lang;
}) {
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setStatus("");
    setSaving(true);
    try {
      // فونٹ پہلے لوڈ ہو جائیں تاکہ اردو لکھائی درست بنے
      try {
        await Promise.race([
          document.fonts.ready,
          new Promise((r) => setTimeout(r, 3000)),
        ]);
      } catch {
        /* فونٹ نہ بھی لوڈ ہوں تو بھی تصویر بنائیں گے */
      }

      const rows = data.rows;
      const family = fontFamily(lang);
      const scale = 2;
      const W = 430;
      const headerH = data.madrasaAddress ? 158 : 128;
      // آخری 156 میں دستخط/مہر کی جگہ (لائن سے اوپر) بھی شامل ہے
      const H = headerH + 64 + rows.length * 38 + 156;
      const canvas = document.createElement("canvas");
      canvas.width = W * scale;
      canvas.height = H * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas نہیں بنا");
      ctx.scale(scale, scale);
      ctx.direction = "rtl";
      const g: CanvasRenderingContext2D = ctx;

      // پس منظر
      ctx.fillStyle = WHITE;
      ctx.fillRect(0, 0, W, H);

      // سرنامہ — سمندری تدریج + سنہری لہر (اسکرین جیسا)
      const grad = ctx.createLinearGradient(W, 0, 0, headerH);
      grad.addColorStop(0, SEA_DARK);
      grad.addColorStop(1, SEA);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, headerH);
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.ellipse(W / 2, headerH + 22, W * 0.62, 26, 0, Math.PI, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(W / 2, headerH + 22, W * 0.62, 26, 0, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();

      ctx.textAlign = "center";
      fitFont(ctx, data.madrasaName, 27, W - 48, family, 700);
      ctx.fillStyle = GOLD_BRIGHT;
      ctx.fillText(data.madrasaName, W / 2, 46);
      let headY = 46;
      if (data.madrasaAddress) {
        fitFont(ctx, data.madrasaAddress, 16, W - 48, family, 400);
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillText(data.madrasaAddress, W / 2, 78);
        headY = 78;
      }
      ctx.font = `700 18px ${family}`;
      const titleW = Math.min(
        ctx.measureText(data.title).width + 36,
        W - 40,
      );
      const pillY = headY + 12;
      ctx.fillStyle = "rgba(193,154,46,0.25)";
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(W / 2 - titleW / 2, pillY, titleW, 34, 17);
      ctx.fill();
      ctx.stroke();
      fitFont(ctx, data.title, 18, titleW - 24, family, 700);
      ctx.fillStyle = WHITE;
      ctx.fillText(data.title, W / 2, pillY + 25);

      // نمبر کی پٹی
      const stripY = headerH + 14;
      ctx.fillStyle = GOLD_SOFT;
      ctx.beginPath();
      ctx.roundRect(20, stripY, W - 40, 42, 8);
      ctx.fill();
      ctx.textAlign = "right";
      ctx.font = `400 16px ${family}`;
      ctx.fillStyle = MUTED;
      ctx.fillText(data.numberLabel, W - 34, stripY + 28);
      fitFont(ctx, data.numberValue, 24, 190, family, 700);
      ctx.textAlign = "left";
      ctx.fillStyle = SEA_DARK;
      ctx.fillText(data.numberValue, 34, stripY + 29);

      // تفصیل کی سطریں — لیبل دائیں، قیمت بائیں
      let y = stripY + 42 + 38;
      for (const [label, value] of rows) {
        ctx.textAlign = "right";
        ctx.font = `400 17px ${family}`;
        ctx.fillStyle = MUTED;
        ctx.fillText(label, W - 22, y);
        fitFont(ctx, value, 17, 220, family, 700);
        ctx.textAlign = "left";
        ctx.fillStyle = TEXT;
        ctx.fillText(value, 22, y);
        ctx.strokeStyle = "#c8d4e2";
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(22, y + 12);
        ctx.lineTo(W - 22, y + 12);
        ctx.stroke();
        ctx.setLineDash([]);
        y += 38;
      }

      // مہر + دستخط — سفید پس منظر غائب (multiply)
      async function drawMark(
        url: string | null | undefined,
        cx: number,
        maxW: number,
        maxH: number,
        bottom: number,
      ) {
        if (!url) return;
        try {
          const img = await loadMark(url);
          const sc = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
          const dw = img.naturalWidth * sc;
          const dh = img.naturalHeight * sc;
          g.save();
          g.globalCompositeOperation = "multiply";
          g.drawImage(img, cx - dw / 2, bottom - dh, dw, dh);
          g.restore();
        } catch {
          /* تصویر نہ آئے تو بھی پرچی بنے گی */
        }
      }
      await drawMark(data.signatureUrl, (W * 3) / 4, 160, 56, H - 62);
      await drawMark(data.stampUrl, W / 4, 110, 72, H - 62);

      // دستخط + جاری کردہ
      const footY = H - 58;
      ctx.strokeStyle = "#9aa8ba";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(W - 22, footY);
      ctx.lineTo(W / 2 + 14, footY);
      ctx.moveTo(W / 2 - 14, footY);
      ctx.lineTo(22, footY);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.font = `400 16px ${family}`;
      ctx.fillStyle = MUTED;
      ctx.fillText(t(lang, "exam.result.sign_mohtamim"), (W * 3) / 4, footY + 28);
      ctx.fillText(t(lang, "exam.result.sign_issued"), W / 4, footY + 28);

      // سنہری کنارہ
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, W - 3, H - 3);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) throw new Error("تصویر نہیں بنی");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = data.filename;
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
