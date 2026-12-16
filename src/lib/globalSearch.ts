/**
 * پورے نظام میں تلاش (16-12-2026)
 * نام، رجسٹریشن نمبر، فون یا رسید نمبر (R-/V-/Z-/U-/D-/W-/SE-)
 * سے طالب علم، استاد، عملہ اور رسیدیں ایک جگہ ملتی ہیں۔
 * یہ فائل صرف تلاش کے لفظ کی صفائی اور رسید نمبر کی پہچان رکھتی
 * ہے — اصل سوال /search صفحے پر ہیں، اجازت اور شعبے کی حد کے ساتھ۔
 */
import { normalizeDigits } from "@/lib/parseNumber";

/** تلاش کا لفظ صاف کریں: اردو/عربی ہندسے عام شکل میں، اور وہ
 * نشانیاں ہٹا دیں جن سے ڈیٹا بیس کی تلاش ٹوٹ سکتی ہے۔ */
export function normalizeSearchQuery(raw: string): string {
  return normalizeDigits(raw ?? "")
    .replace(/[%_,\\()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type ReceiptPrefix = "R" | "V" | "Z" | "U" | "D" | "W" | "SE";

export interface ReceiptQuery {
  prefix: ReceiptPrefix;
  /** نمبر بغیر ابتدائی صفر کے، جیسے "12" */
  number: string;
  /** ڈیٹا بیس میں ملانے کی شکل، جیسے "R-%12" (R-0012 بھی ملے) */
  pattern: string;
}

/**
 * رسید نمبر پہچانیں: "R-12"، "r 12"، "SE-3"، "V-۰۰۷" وغیرہ۔
 * رسید نہ ہو تو null — پھر عام نام/فون والی تلاش چلتی ہے۔
 */
export function parseReceiptQuery(raw: string): ReceiptQuery | null {
  const q = normalizeDigits(raw ?? "").trim().toUpperCase();
  const m = q.match(/^(SE|R|V|Z|U|D|W)[-\s]?0*(\d+)$/);
  if (!m) return null;
  const prefix = m[1] as ReceiptPrefix;
  const number = m[2];
  return { prefix, number, pattern: `${prefix}-%${number}` };
}

/** ہر گروپ میں زیادہ سے زیادہ نتائج — صفحہ ہلکا رہے (Cloudflare حد) */
export const SEARCH_LIMIT = 20;
