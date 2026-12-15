/**
 * ہلکی اردو فارمیٹنگ — Cloudflare مفت حد (10ms CPU) کے لیے۔
 * toLocaleString/toLocaleDateString("ur-PK") ہر قطار پر بھاری پڑتا ہے
 * اور Error 1102 آ سکتا ہے؛ یہ سادہ حساب اسی نتیجے کے قریب ہے۔
 */
const URDU_DIGITS = "0123456789"; // حمید کا حکم 15-12-2026: عام گنتی (انگریزی ہندسے)

export function urduNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const neg = value < 0;
  const digits = String(Math.abs(Math.trunc(value)));
  let grouped = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) grouped += ",";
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

/** "2026-12-15" → "منگل، 15 دسمبر 2026" (بغیر Intl) */
export function urduDateLong(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}، ${plain(d)} ${MONTHS[m - 1]} ${plain(y)}`;
}

/** "2026-12-15" → "15/12/2026" جیسی مختصر تاریخ (بغیر Intl) */
export function urduDateShort(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${plain(d)}/${plain(m)}/${plain(y)}`;
}

/** اعشاریہ سمیت، زیادہ سے زیادہ دیے گئے ہندسے (maximumFractionDigits کا ہلکا بدل) */
export function urduDecimal(value: number, maxFraction = 1): string {
  const rounded = Number(value.toFixed(maxFraction));
  const neg = rounded < 0;
  const [int, frac] = String(Math.abs(rounded)).split(".");
  let out = urduNumber(Number(int));
  if (frac) out += "." + frac.split("").map((c) => URDU_DIGITS[Number(c)]).join("");
  return (neg ? "-" : "") + out;
}

/** بغیر گروپنگ کے اردو ہندسے (useGrouping:false کا ہلکا بدل) */
export function urduPlain(value: number): string {
  return String(Math.trunc(value)).split("").map((c) => (c === "-" ? "-" : URDU_DIGITS[Number(c)])).join("");
}

const ARABIC_DIGITS = "0123456789"; // عام گنتی ہر زبان میں
/** زبان کے مطابق ہندسے: ar = عربی، ورنہ اردو (numLocale کا ہلکا بدل) */
export function localeNumber(value: number, locale: string): string {
  if (locale.startsWith("ar")) {
    const neg = value < 0;
    const digits = String(Math.abs(Math.trunc(value)));
    let grouped = "";
    for (let i = 0; i < digits.length; i++) {
      if (i > 0 && (digits.length - i) % 3 === 0) grouped += ",";
      grouped += ARABIC_DIGITS[Number(digits[i])];
    }
    return (neg ? "-" : "") + grouped;
  }
  return urduNumber(value);
}

/** Date سے مختصر تاریخ DD/MM/YYYY اردو ہندسوں میں */
export function urduDateFromDate(d: Date): string {
  if (Number.isNaN(d.getTime())) return "";
  return `${plain(d.getDate())}/${plain(d.getMonth() + 1)}/${plain(d.getFullYear())}`;
}

/** Date سے لمبی تاریخ: منگل، 15 دسمبر 2026 */
export function urduDateLongFromDate(d: Date): string {
  if (Number.isNaN(d.getTime())) return "";
  return `${WEEKDAYS[d.getDay()]}، ${plain(d.getDate())} ${MONTHS[d.getMonth()]} ${plain(d.getFullYear())}`;
}

/** Date سے: 15 دسمبر 2026 */
export function urduDayMonthYear(d: Date): string {
  if (Number.isNaN(d.getTime())) return "";
  return `${plain(d.getDate())} ${MONTHS[d.getMonth()]} ${plain(d.getFullYear())}`;
}

/** Date سے: دسمبر 2026 */
export function urduMonthYear(d: Date): string {
  if (Number.isNaN(d.getTime())) return "";
  return `${MONTHS[d.getMonth()]} ${plain(d.getFullYear())}`;
}

/** Date سے صرف دن کا نام: منگل */
export function urduWeekday(d: Date): string {
  if (Number.isNaN(d.getTime())) return "";
  return WEEKDAYS[d.getDay()];
}

/** پاکستان وقت (UTC+5، DST نہیں) کے حصے — Intl کے بغیر */
export function karachiParts(now: Date): { year: number; month: number; day: number } {
  const shifted = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

const MONTHS_SHORT = ["جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون", "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر"];
/** Date سے: 15 دسمبر 2026، 2:30 PM جیسی تاریخ+وقت */
export function urduDateTime(d: Date, shortMonth = false): string {
  if (Number.isNaN(d.getTime())) return "";
  const month = (shortMonth ? MONTHS_SHORT : MONTHS)[d.getMonth()];
  let h = d.getHours();
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  const min = String(d.getMinutes()).padStart(2, "0").split("").map((c) => URDU_DIGITS[Number(c)]).join("");
  return `${plain(d.getDate())} ${month} ${plain(d.getFullYear())}، ${plain(h)}:${min} ${ampm}`;
}

const WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
function plainAr(n: number): string {
  return String(n).split("").map((c) => ARABIC_DIGITS[Number(c)]).join("");
}
/** زبان کے مطابق لمبی تاریخ (TopBar) */
export function localeDateLong(d: Date, locale: string): string {
  if (Number.isNaN(d.getTime())) return "";
  if (locale.startsWith("ar")) return `${WEEKDAYS_AR[d.getDay()]}، ${plainAr(d.getDate())} ${MONTHS_AR[d.getMonth()]} ${plainAr(d.getFullYear())}`;
  return urduDateLongFromDate(d);
}
/** زبان کے مطابق مختصر تاریخ */
export function localeDateShort(d: Date, locale: string): string {
  if (Number.isNaN(d.getTime())) return "";
  if (locale.startsWith("ar")) return `${plainAr(d.getDate())}/${plainAr(d.getMonth() + 1)}/${plainAr(d.getFullYear())}`;
  return urduDateFromDate(d);
}
