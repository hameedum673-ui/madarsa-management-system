/**
 * مرحلہ 8 (ترمیم) — فیس کی رسید تصویر کے طور پر محفوظ کرنے کا بٹن (کلائنٹ)
 * رسید کو canvas پر کھینچ کر PNG بنایا جاتا ہے — اس لیے کوئی PDF نہیں بنتا۔
 * اردو لکھائی canvas کی اپنی لکھائی سے بنتی ہے، اس لیے حروف ویسے ہی جڑتے ہیں
 * جیسے اسکرین پر نظر آتے ہیں۔ فون پر ڈاؤن لوڈ ہونے والی تصویر گیلری میں
 * Downloads میں نظر آتی ہے (ویب سائٹ براہِ راست گیلری میں نہیں ڈال سکتی)۔
 */
"use client";

import { useState } from "react";
import { t, type Lang } from "@/i18n/dictionary";

export interface ReceiptImageData {
  madrasaName: string;
  /** اپنے مدرسے کا پتہ (عمومی ریکارڈ سے) — نہ ہو تو لائن نہیں بنتی */
  madrasaAddress: string | null;
  receiptNumber: string;
  studentName: string;
  fatherName: string;
  registrationNumber: string;
  monthLabel: string;
  amountLabel: string;
  paymentDate: string;
  paymentMethodLabel: string;
  note: string | null;
  statusLabel: string;
}

const NAVY = "#123a63";
const GOLD = "#c19a2e";
const GOLD_SOFT = "#f3e9cd";
const TEXT = "#182638";
const MUTED = "#5d6f86";
const LINE = "#dde4ee";
const WHITE = "#ffffff";

const FONT = '"Noto Naskh Arabic", serif';

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  size: number,
  maxWidth: number,
  weight = 700,
): void {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (s > 11 && ctx.measureText(text).width > maxWidth) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
}

export default function SaveReceiptImageButton({
  data,
  lang = "ur",
}: {
  data: ReceiptImageData;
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

      const rows: [string, string][] = [
        [t(lang, "col.student"), data.studentName],
        [t(lang, "col.father"), data.fatherName],
        [t(lang, "col.reg"), data.registrationNumber],
        [t(lang, "fees.month"), data.monthLabel],
        [t(lang, "fee.amount_label"), data.amountLabel],
        [t(lang, "fee.date_label"), data.paymentDate],
        [t(lang, "fee.method_label"), data.paymentMethodLabel],
      ];
      if (data.note) rows.push([t(lang, "fee.form.note"), data.note]);
      rows.push([t(lang, "col.status"), data.statusLabel]);

      const scale = 2;
      const W = 320;
      const H = 200 + rows.length * 30 + 16;
      const canvas = document.createElement("canvas");
      canvas.width = W * scale;
      canvas.height = H * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas نہیں بنا");
      ctx.scale(scale, scale);
      ctx.direction = "rtl";

      // پس منظر + سنہری کنارہ
      ctx.fillStyle = WHITE;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, W - 3, H - 3);

      // اوپر والا نیوی حصہ
      ctx.fillStyle = NAVY;
      ctx.fillRect(3, 3, W - 6, 105);
      ctx.textAlign = "center";
      fitFont(ctx, data.madrasaName, 20, W - 32, 700);
      ctx.fillStyle = GOLD;
      ctx.fillText(data.madrasaName, W / 2, 40);
      if (data.madrasaAddress) {
        fitFont(ctx, data.madrasaAddress, 13, W - 32, 400);
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        ctx.fillText(data.madrasaAddress, W / 2, 66);
      }
      ctx.font = `700 17px ${FONT}`;
      ctx.fillStyle = WHITE;
      ctx.fillText(t(lang, "fee.receipt_title"), W / 2, 94);

      // رسید نمبر کی پٹی
      const stripY = 124;
      ctx.fillStyle = GOLD_SOFT;
      ctx.fillRect(16, stripY, W - 32, 44);
      ctx.textAlign = "right";
      ctx.font = `13px ${FONT}`;
      ctx.fillStyle = MUTED;
      ctx.fillText(t(lang, "col.receipt"), W - 26, stripY + 28);
      fitFont(ctx, data.receiptNumber, 22, 150, 700);
      ctx.textAlign = "left";
      ctx.fillStyle = NAVY;
      ctx.fillText(data.receiptNumber, 26, stripY + 28);

      // تفصیل کی سطریں — لیبل دائیں، قیمت بائیں
      let y = stripY + 44 + 30;
      for (const [label, value] of rows) {
        ctx.textAlign = "right";
        ctx.font = `15px ${FONT}`;
        ctx.fillStyle = MUTED;
        ctx.fillText(label, W - 16, y);
        fitFont(ctx, value, 15, 168, 700);
        ctx.textAlign = "left";
        ctx.fillStyle = TEXT;
        ctx.fillText(value, 16, y);
        ctx.strokeStyle = LINE;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(16, y + 10);
        ctx.lineTo(W - 16, y + 10);
        ctx.stroke();
        y += 30;
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) throw new Error("تصویر نہیں بنی");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `receipt-${data.receiptNumber}.png`;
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
