import { karachiParts, urduPlain } from "@/lib/urduFormat";
/**
 * ہجری تاریخ — کوڈ سے حساب، فون کے براؤزر پر انحصار نہیں
 *
 * مسئلہ: پہلے ہجری تاریخ فون کے Intl (ur-PK-u-ca-islamic) سے بنتی تھی۔
 * کچھ فون کے براؤزر میں اسلامی کیلنڈر کا ڈیٹا نہیں ہوتا، اس لیے وہاں دوسری
 * تاریخ «قبل مسیح» دکھائی دیتی تھی — ہجری نہیں۔
 * حل: مشہور جدولی (Kuwaiti) طریقے سے عیسوی تاریخ کو ہجری میں بدلا جاتا ہے،
 * مہینوں کے نام اردو میں خود لکھے جاتے ہیں۔ یہ ہر براؤزر میں ایک جیسی تاریخ دیتا ہے۔
 * نوٹ: یہ حسابی ہجری تاریخ ہے؛ چاند دیکھنے کے سرکاری اعلان سے ایک دن کا
 * فرق ممکن ہے (جیسے ہر حسابی کیلنڈر میں ہوتا ہے)۔
 * انشانکن: حساب میں ایک دن کا اضافہ کیا گیا ہے تاکہ تاریخ ام القریٰ اور
 * سول اسلامی کیلنڈر کے درمیان آئے — 2025-2027 کے ہفتہ وار نمونے میں یہ
 * دونوں حوالوں سے اکثر بالکل درست اور زیادہ سے زیادہ ایک دن کا فرق رکھتی ہے۔
 * درستگی (migration 066): مالک عمومی ریکارڈ میں `hijri_offset` (-1/0/1)
 * بدل سکتا ہے — حساب میں اتنے دن کا فرق لگا دیا جاتا ہے۔
 */

export const HIJRI_MONTHS_UR = [
  "محرم",
  "صفر",
  "ربیع الاول",
  "ربیع الثانی",
  "جمادی الاول",
  "جمادی الثانی",
  "رجب",
  "شعبان",
  "رمضان",
  "شوال",
  "ذوالقعدہ",
  "ذوالحجہ",
];

/** عیسوی تاریخ (سال، مہینہ، دن) ← جولین دن */
function gregorianToJD(y: number, m: number, d: number): number {
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return (
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    d +
    b -
    1524.5
  );
}

/** ہجری تاریخ (سال، مہینہ، دن) ← جولین دن */
function islamicToJD(y: number, m: number, d: number): number {
  return (
    d +
    Math.ceil(29.5 * (m - 1)) +
    (y - 1) * 354 +
    Math.floor((3 + 11 * y) / 30) +
    1948439.5 -
    1
  );
}

/** جولین دن ← ہجری تاریخ */
function jdToIslamic(jd: number): { day: number; month: number; year: number } {
  const j = Math.floor(jd) + 0.5;
  const year = Math.floor((30 * (j - 1948439.5) + 10646) / 10631);
  const firstOfYear = islamicToJD(year, 1, 1);
  const month = Math.min(12, Math.ceil((j - (29 + firstOfYear)) / 29.5) + 1);
  const day = Math.floor(j - islamicToJD(year, month, 1)) + 1;
  return { day, month, year };
}

/** عیسوی تاریخ (سال، مہینہ، دن) ← ہجری تاریخ (ایک دن کی انشانکن + مالک کی درستگی کے ساتھ) */
export function gregorianToHijri(
  y: number,
  m: number,
  d: number,
  offset = 0,
): { day: number; month: number; year: number } {
  const off = offset === -1 || offset === 1 ? offset : 0;
  return jdToIslamic(gregorianToJD(y, m, d) + 1 + off);
}

/** دی گئی تاریخ کی پاکستان کے وقت کے مطابق ہجری تاریخ — اردو الفاظ میں */
export function hijriTodayUrdu(now: Date, offset = 0): string {
  const kp = karachiParts(now);
  const h = gregorianToHijri(kp.year, kp.month, kp.day, offset);
  const num = (n: number) =>
    urduPlain(n);
  return `${num(h.day)} ${HIJRI_MONTHS_UR[h.month - 1]}، ${num(h.year)}ھ`;
}

/** مرحلہ 102 — ہجری مہینوں کے عربی نام (وہی حسابی طریقہ، وہی انشانکن) */
export const HIJRI_MONTHS_AR = [
  "محرم",
  "صفر",
  "ربيع الأول",
  "ربيع الآخر",
  "جمادى الأولى",
  "جمادى الآخرة",
  "رجب",
  "شعبان",
  "رمضان",
  "شوال",
  "ذو القعدة",
  "ذو الحجة",
];

/**
 * مرحلہ 87 — ہجری مہینہ (تنخواہ کے لیے) — شکل "1447-06"
 * مہینہ درست ہے؟ سال چار ہندسے، مہینہ 01 تا 12۔
 */
export function isValidHijriMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** "1447-06" ← «جمادی الثانی 1447ھ» (عربی میں عربی نام) */
export function formatHijriMonth(value: string, lang: "ur" | "ar" = "ur"): string {
  if (!isValidHijriMonth(value)) return value;
  const year = value.slice(0, 4);
  const month = Number(value.slice(5, 7));
  const names = lang === "ar" ? HIJRI_MONTHS_AR : HIJRI_MONTHS_UR;
  return `${names[month - 1]} ${year}${lang === "ar" ? "هـ" : "ھ"}`;
}

/** پاکستان کے وقت کے مطابق موجودہ ہجری مہینہ — "1447-06" (درستگی کے ساتھ) */
export function currentHijriMonth(offset = 0, now: Date = new Date()): string {
  const kp = karachiParts(now);
  const h = gregorianToHijri(kp.year, kp.month, kp.day, offset);
  return `${h.year}-${String(h.month).padStart(2, "0")}`;
}

/** ہجری مہینہ آگے/پیچھے کریں — مثلاً "1447-12" +1 ← "1448-01" */
export function shiftHijriMonth(value: string, delta: number): string {
  if (!isValidHijriMonth(value)) return value;
  const total = Number(value.slice(0, 4)) * 12 + (Number(value.slice(5, 7)) - 1) + delta;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** دی گئی تاریخ کی پاکستان کے وقت کے مطابق ہجری تاریخ — عربی الفاظ میں */
export function hijriTodayArabic(now: Date, offset = 0): string {
  const kp = karachiParts(now);
  const h = gregorianToHijri(kp.year, kp.month, kp.day, offset);
  const num = (n: number) =>
    urduPlain(n);
  return `${num(h.day)} ${HIJRI_MONTHS_AR[h.month - 1]}، ${num(h.year)}هـ`;
}
