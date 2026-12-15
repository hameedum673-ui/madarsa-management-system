/**
 * آمدنی کی رسید تصویر کے طور پر محفوظ کرنے کا بٹن (کلائنٹ)
 * canvas پر بالکل اسکرین جیسی چوڑی رسید بنتی ہے (13-12-2026)۔
 */
"use client";

import { useState } from "react";
import { t, type Lang } from "@/i18n/dictionary";
import type { IncomeReceiptData } from "@/components/IncomeReceipt";
import { urduNumber } from "@/lib/urduFormat";

const SEA = "#0e6b66";
const SEA_DARK = "#0a4a47";
const GOLD = "#c19a2e";
const GOLD_BRIGHT = "#e8c85a";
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

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("logo"));
    img.src = url;
  });
}

export default function SaveIncomeReceiptImageButton({
  data,
  filename,
  lang = "ur",
}: {
  data: IncomeReceiptData;
  filename: string;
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
      const W = 1080;
      const H = (data.phone ? 168 : data.madrasaAddress ? 132 : 100) + 690;
      const canvas = document.createElement("canvas");
      canvas.width = W * scale;
      canvas.height = H * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas نہیں بنا");
      ctx.scale(scale, scale);
      ctx.direction = "rtl";
      const g: CanvasRenderingContext2D = ctx;

      ctx.fillStyle = WHITE;
      ctx.fillRect(0, 0, W, H);

      // اوپر رنگین پٹی
      const headerH = data.phone ? 168 : data.madrasaAddress ? 132 : 100;
      const grad = ctx.createLinearGradient(W, 0, 0, headerH);
      grad.addColorStop(0, SEA_DARK);
      grad.addColorStop(1, SEA);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, headerH);

      ctx.textAlign = "right";
      fitFont(ctx, data.madrasaName, 44, 760, family, 800);
      ctx.fillStyle = GOLD_BRIGHT;
      ctx.fillText(data.madrasaName, W - 44, 60);
      if (data.madrasaAddress) {
        fitFont(ctx, data.madrasaAddress, 27, 760, family, 400);
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.fillText(data.madrasaAddress, W - 44, 106);
      }

      // لوگو + فون — بائیں طرف
      let sideY = 18;
      if (data.logoUrl) {
        try {
          const img = await loadImage(data.logoUrl);
          ctx.fillStyle = WHITE;
          ctx.beginPath();
          ctx.roundRect(36, sideY, 92, 92, 14);
          ctx.fill();
          const sc = Math.min(84 / img.naturalWidth, 84 / img.naturalHeight);
          const dw = img.naturalWidth * sc;
          const dh = img.naturalHeight * sc;
          ctx.drawImage(img, 36 + (92 - dw) / 2, sideY + (92 - dh) / 2, dw, dh);
          sideY += 100;
        } catch {
          /* لوگو نہ آئے تو بھی رسید بنے گی */
        }
      }
      if (data.phone) {
        ctx.textAlign = "right";
        ctx.font = `700 26px ${family}`;
        ctx.fillStyle = WHITE;
        ctx.fillText(data.phone, W - 44, data.madrasaAddress ? 146 : 110);
      }

      // عنوان کی پٹی
      const titleY = headerH + 26;
      ctx.font = `700 28px ${family}`;
      const titleW = ctx.measureText(data.title).width + 52;
      ctx.fillStyle = SEA;
      ctx.beginPath();
      ctx.roundRect(W - 44 - titleW, titleY, titleW, 52, 26);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = WHITE;
      ctx.fillText(data.title, W - 44 - titleW / 2, titleY + 37);
      if (data.voided) {
        ctx.font = `700 26px ${family}`;
        const voidW = ctx.measureText(data.statusLabel).width + 44;
        ctx.fillStyle = "#b3261e";
        ctx.beginPath();
        ctx.roundRect(W - 60 - titleW - voidW, titleY, voidW, 52, 26);
        ctx.fill();
        ctx.fillStyle = WHITE;
        ctx.fillText(
          data.statusLabel,
          W - 60 - titleW - voidW / 2,
          titleY + 36,
        );
      }

      // سطریں
      const right = W - 44;
      const left = 44;
      let y = titleY + 116;
      function cell(
        label: string,
        value: string,
        x: number,
        maxW: number,
        valueSize = 30,
        valueColor = TEXT,
      ) {
        g.textAlign = "right";
        g.font = `400 27px ${family}`;
        g.fillStyle = MUTED;
        const labelText = `${label}:`;
        g.fillText(labelText, x, y);
        const labelW = g.measureText(labelText).width;
        fitFont(g, value, valueSize, maxW - labelW - 18, family, 700);
        g.fillStyle = valueColor;
        g.fillText(value, x - labelW - 16, y);
      }
      function rowLine() {
        g.strokeStyle = "#c8d4e2";
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(left, y + 18);
        g.lineTo(right, y + 18);
        g.stroke();
        y += 74;
      }

      cell(t(lang, "col.date"), data.date, right, 480);
      cell(t(lang, "col.receipt"), data.receiptNumber, right - 520, 470);
      rowLine();
      cell(t(lang, "receipt.respected"), data.personName, right, 990, 36, SEA_DARK);
      rowLine();
      cell(
        t(lang, "col.amount"),
        `${urduNumber(data.amount)} ${t(lang, "audit.detail.currency")}`,
        right,
        480,
        36,
        SEA_DARK,
      );
      cell(t(lang, "receipt.words"), data.amountWords, right - 520, 470);
      rowLine();
      cell(t(lang, "receipt.head"), data.headLabel, right, 480);
      cell(
        t(lang, "students.section_filter"),
        data.sectionLabel,
        right - 520,
        470,
      );
      rowLine();
      cell(t(lang, "fee.method_label"), data.methodLabel, right, 480);
      if (data.note) {
        cell(t(lang, "fee.form.note"), data.note, right - 520, 470);
      }
      rowLine();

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
          const img = await loadImage(url);
          const sc = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
          const dw = img.naturalWidth * sc;
          const dh = img.naturalHeight * sc;
          g.save();
          g.globalCompositeOperation = "multiply";
          g.drawImage(img, cx - dw / 2, bottom - dh, dw, dh);
          g.restore();
        } catch {
          /* تصویر نہ آئے تو بھی رسید بنے گی */
        }
      }
      await drawMark(data.stampUrl, left + 130, 170, 92, H - 70);
      await drawMark(data.signatureUrl, right - 160, 260, 72, H - 70);

      // دستخط وصول کنندہ
      const signY = H - 66;
      ctx.strokeStyle = "#9aa8ba";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(right - 320, signY);
      ctx.lineTo(right, signY);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.font = `400 25px ${family}`;
      ctx.fillStyle = MUTED;
      ctx.fillText(t(lang, "receipt.received_by_sign"), right - 160, signY + 40);
      ctx.beginPath();
      ctx.moveTo(left, signY);
      ctx.lineTo(left + 260, signY);
      ctx.stroke();
      ctx.fillText(t(lang, "exam.result.sign_issued"), left + 130, signY + 40);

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
      a.download = filename;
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
