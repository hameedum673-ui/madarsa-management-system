/**
 * ہلکی اردو فارمیٹنگ — Cloudflare مفت حد (10ms CPU) کے لیے۔
 * toLocaleString/toLocaleDateString("ur-PK") ہر قطار پر بھاری پڑتا ہے
 * اور Error 1102 آ سکتا ہے؛ یہ سادہ حساب اسی نتیجے کے قریب ہے۔
 */
const URDU_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function urduNumber(value: number): string {
  const neg = value < 0;
  const digits = String(Math.abs(Math.trunc(value)));
  let grouped = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) grouped += "٬";
    grouped += URDU_DIGITS[Number(digits[i])];
  }
  return (neg ? "-" : "") + grouped;
}

function plain(n: number): string {
  return String(n).split("").map((c) => URDU_DIGITS[Number(c)]).join("");
}

const WEEKDAYS = ["اتوار", "پیر", "منگل", "بدھ", "جمعرات", "جمعہ", "ہفتہ"];
const MONTHS = [
  "جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون",
  "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر",
];

/** "2026-12-15" → "منگل، ۱۵ دسمبر ۲۰۲۶" (بغیر Intl) */
export function urduDateLong(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}، ${plain(d)} ${MONTHS[m - 1]} ${plain(y)}`;
}

/** "2026-12-15" → "۱۵؍۱۲؍۲۰۲۶" جیسی مختصر تاریخ (بغیر Intl) */
export function urduDateShort(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${plain(d)}/${plain(m)}/${plain(y)}`;
}
