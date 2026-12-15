/**
 * مرحلہ 44 — WhatsApp پیغامات (wa.me لنک)
 * سسٹم خود پیغام نہیں بھیجتا — بٹن دبانے سے WhatsApp کھلتا ہے، سرپرست
 * کا نمبر اور پیغام پہلے سے لکھا ہوتا ہے؛ بھیجنے کا بٹن صارف خود
 * WhatsApp میں دباتا ہے۔
 */
import { createClient } from "@/lib/supabase/server";
import { getMyMadrasa } from "@/lib/students";
import { urduDecimal, urduNumber } from "@/lib/urduFormat";
import { normalizeDigits } from "@/lib/parseNumber";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export const MADRASA_NAME_FALLBACK =
  "جامعہ منیجمنٹ سسٹم";

/**
 * فون نمبر کو WhatsApp والی شکل میں کریں (92 + 10 ہندسے)
 * 03XX... → 92XXXXXXXXXX، 92XX... → ویسے ہی — نہ ہو سکے تو null
 */
export function normalizePhoneForWhatsApp(
  phone: string | null | undefined,
): string | null {
  if (!phone) return null;
  const digits = normalizeDigits(phone).replace(/\D/g, "");
  // 0092 والا بین الاقوامی انداز بھی چلے (0092 + 10 ہندسے)
  if (/^0092\d{10}$/.test(digits)) return digits.slice(2);
  if (/^92\d{10}$/.test(digits)) return digits;
  if (/^0\d{10}$/.test(digits)) return `92${digits.slice(1)}`;
  if (/^3\d{9}$/.test(digits)) return `92${digits}`;
  return null;
}

/**
 * مرحلہ 46 — پیغام بھیجنے والا نمبر: پہلے واٹس ایپ نمبر، نہ ہو تو
 * رابطہ نمبر (پرانے ریکارڈ کا کام رُکے نہیں)
 */
export function messagePhone(
  guardianPhone: string | null | undefined,
  whatsappNumber: string | null | undefined,
): string | null {
  // واٹس ایپ نمبر درست ہو تو وہی؛ غلط لکھا ہو تو رابطہ نمبر آزمائیں —
  // غلط واٹس ایپ نمبر درست رابطہ نمبر کو روکے نہیں۔ دونوں غلط ہوں
  // تو null، تاکہ مردہ (خالی صفحہ کھولنے والا) بٹن ہی نہ بنے۔
  if (normalizePhoneForWhatsApp(whatsappNumber))
    return (whatsappNumber ?? "").trim();
  if (normalizePhoneForWhatsApp(guardianPhone))
    return (guardianPhone ?? "").trim();
  return null;
}

/** WhatsApp کھولنے والا لنک — نمبر درست نہ ہو تو null */
export function whatsappLink(
  phone: string | null | undefined,
  message: string,
): string | null {
  const normalized = normalizePhoneForWhatsApp(phone);
  if (!normalized || !message.trim()) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

/** نمبر کے بغیر WhatsApp پر بھیجنا — گروپ/رابطہ خود چنا جاتا ہے */
export function whatsappShareLink(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/** اطلاع کا تیار پیغام (14-12-2026) */
export function noticeMessage(args: {
  madrasaName: string;
  title: string;
  body: string | null;
  date: string;
}): string {
  const lines = [
    `السلام علیکم ورحمة الله وبركاته!`,
    `${args.madrasaName} کی طرف سے اطلاع:`,
    ``,
    args.title,
  ];
  if (args.body) lines.push(args.body);
  lines.push(``, `تاریخ: ${args.date}`);
  return lines.join("\n");
}

/** مدرسے کا نام (ڈیٹا بیس سے؛ نہ ملے تو پرانا نام) */
export async function getMadrasaNameForMessage(
  supabase: ServerClient,
): Promise<string> {
  try {
    const mine = await getMyMadrasa(supabase);
    if (!mine) return MADRASA_NAME_FALLBACK;
    const { data } = await supabase
      .from("madrasas")
      .select("name")
      .eq("id", mine.madrasaId)
      .single();
    return (data as { name?: string } | null)?.name ?? MADRASA_NAME_FALLBACK;
  } catch {
    return MADRASA_NAME_FALLBACK;
  }
}

function money(value: number): string {
  return `${urduNumber(value)} روپے`;
}

/** بقایا فیس کی یاد دہانی کا پیغام */
export function feeReminderMessage(args: {
  madrasaName: string;
  studentName: string;
  monthUrdu: string;
  expected: number;
  paid: number;
}): string {
  const balance = args.expected - args.paid;
  return (
    `السلام علیکم ورحمة الله وبركاته! ${args.madrasaName} کی طرف سے اطلاع ہے ` +
    `کہ طالب علم ${args.studentName} کی ${args.monthUrdu} کی فیس ${money(args.expected)} ہے۔ ` +
    `ادا شدہ: ${money(args.paid)}۔ بقایا: ${money(balance)}۔ ` +
    `براہِ کرم بقایا فیس جلد ادا کر دیں۔ جزاک الله خیرا!`
  );
}

/** امتحان کے نتیجے کا پیغام */
export function examResultMessage(args: {
  madrasaName: string;
  studentName: string;
  examName: string;
  obtained: number;
  possible: number;
  percentage: number;
  grade: string;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! ${args.madrasaName} کی طرف سے طالب علم ` +
    `${args.studentName} کے امتحان ${args.examName} کا نتیجہ: کل نمبر ` +
    `${urduNumber(args.obtained)} / ${urduNumber(args.possible)}، ` +
    `فیصد ${urduDecimal(args.percentage, 1)}٪، ` +
    `درجہ ${args.grade}۔ مبارک ہو!`
  );
}

/** داخلہ منظور ہونے کا پیغام */
export function admissionApprovedMessage(args: {
  madrasaName: string;
  applicantName: string;
  departmentLabel: string;
  className: string;
  registrationNumber: string;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! ${args.madrasaName} میں ${args.applicantName} ` +
    `کا داخلہ منظور ہو گیا ہے — شعبہ: ${args.departmentLabel}، جماعت: ${args.className}۔ ` +
    `رجسٹریشن نمبر: ${args.registrationNumber}۔ مبارک ہو!`
  );
}

/** فیس ادا ہونے کی رسید کا پیغام (13-12-2026) */
export function feeReceiptMessage(args: {
  madrasaName: string;
  studentName: string;
  monthUrdu: string;
  amount: number;
  receiptNumber: string;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! ${args.madrasaName} کی طرف سے اطلاع ہے ` +
    `کہ طالب علم ${args.studentName} کی ${args.monthUrdu} کی فیس ` +
    `${money(args.amount)} وصول ہو گئی ہے۔ رسید نمبر: ${args.receiptNumber}۔ ` +
    `جزاک الله خیرا!`
  );
}

/** زکوٰۃ/عشر/عطیہ وصولی پر شکریے کا پیغام (14-12-2026) */
export function donorThanksMessage(args: {
  madrasaName: string;
  personName: string;
  headLabel: string;
  amount: number;
  receiptNumber: string;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! محترم ${args.personName} صاحب، ` +
    `${args.madrasaName} کو آپ کی طرف سے بمد ${args.headLabel} ` +
    `${money(args.amount)} وصول ہو گئے ہیں۔ رسید نمبر: ${args.receiptNumber}۔ ` +
    `اللہ تعالیٰ آپ کے مال میں برکت عطا فرمائے اور اسے قبول فرمائے۔ جزاک الله خیرا!`
  );
}

/** غیر حاضری پر سرپرست کو پیغام (14-12-2026) */
export function absentMessage(args: {
  madrasaName: string;
  studentName: string;
  className: string;
  date: string;
  statusLabel: string;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! ${args.madrasaName} کی طرف سے اطلاع ہے ` +
    `کہ طالب علم ${args.studentName} (جماعت: ${args.className}) ` +
    `${args.date} کو ${args.statusLabel} رہا۔ براہ کرم وجہ سے آگاہ فرمائیں۔ جزاک الله خیرا!`
  );
}

/** تنخواہ ادائیگی پر استاد/عملے کو پیغام (14-12-2026) */
export function salaryMessage(args: {
  madrasaName: string;
  personName: string;
  monthUrdu: string;
  amount: number;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! محترم ${args.personName} صاحب، ` +
    `${args.madrasaName} کی طرف سے ${args.monthUrdu} کی تنخواہ ` +
    `${money(args.amount)} ادا کر دی گئی ہے۔ جزاک الله خیرا!`
  );
}

/** نئے طالب علم کے سرپرست کو خوش آمدید (14-12-2026) */
export function welcomeMessage(args: {
  madrasaName: string;
  studentName: string;
  className: string;
  registrationNumber: string;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! ${args.madrasaName} میں خوش آمدید۔ ` +
    `طالب علم ${args.studentName} کا داخلہ جماعت ${args.className} میں ہو گیا ہے۔ ` +
    `رجسٹریشن نمبر: ${args.registrationNumber}۔ ` +
    `اللہ تعالیٰ اسے علم نافع عطا فرمائے۔ جزاک الله خیرا!`
  );
}

/** اخراجات واؤچر کا پیغام (14-12-2026) */
export function expenseVoucherMessage(args: {
  madrasaName: string;
  title: string;
  categoryLabel: string;
  amount: number;
  voucherNumber: string;
  date: string;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! ${args.madrasaName} کے اخراجات کا واؤچر: ` +
    `${args.title}، مد: ${args.categoryLabel}، رقم: ${money(args.amount)}، ` +
    `واؤچر نمبر: ${args.voucherNumber}، تاریخ: ${args.date}۔`
  );
}

/** استاد/عملے سے رابطے کا پیغام (14-12-2026) */
export function personContactMessage(args: {
  madrasaName: string;
  personName: string;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! محترم ${args.personName} صاحب، ` +
    `${args.madrasaName} کی طرف سے رابطہ کیا جا رہا ہے۔`
  );
}

/** کم حاضری پر سرپرست کو پیغام (15-12-2026) */
export function lowAttendanceMessage(args: {
  madrasaName: string;
  studentName: string;
  className: string;
  monthLabel: string;
  percentage: number;
  absentDays: number;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! ${args.madrasaName} کی طرف سے اطلاع ہے ` +
    `کہ طالب علم ${args.studentName} (جماعت: ${args.className}) کی ` +
    `${args.monthLabel} میں حاضری ${urduNumber(args.percentage)}٪ رہی ` +
    `اور وہ ${urduNumber(args.absentDays)} دن غیر حاضر رہا۔ ` +
    `براہ کرم حاضری کی پابندی کا اہتمام فرمائیں۔ جزاک الله خیرا!`
  );
}

/** امتحان کے مضمون وار اوسط کا خلاصہ بھیجنے کا پیغام (15-12-2026) */
export function examAverageMessage(args: {
  madrasaName: string;
  examName: string;
  className: string | null;
  overallPercentage: number;
  passCount: number;
  countedStudents: number;
  passRate: number;
  subjects: { subject: string; averagePercentage: number }[];
}): string {
  const pct = (n: number) => `${n.toFixed(1)}٪`;
  const lines = [
    `السلام علیکم ورحمة الله وبركاته!`,
    `${args.madrasaName} — امتحان کا خلاصہ: ${args.examName}` +
      (args.className ? ` (جماعت: ${args.className})` : ""),
    ``,
    `جماعت کی مجموعی اوسط: ${pct(args.overallPercentage)}`,
    `کامیابی کی شرح: ${pct(args.passRate)} (${urduNumber(args.passCount)} از ${urduNumber(args.countedStudents)} طلبہ کامیاب)`,
    ``,
    `مضمون وار اوسط (کمزور سے مضبوط):`,
    ...args.subjects.map(
      (s) => `${s.subject}: ${pct(s.averagePercentage)}`,
    ),
  ];
  return lines.join("\n");
}

export function classAttendanceMessage(args: {
  madrasaName: string;
  dateLabel: string;
  rows: { label: string; present: number; total: number; percentage: number | null }[];
}): string {
  const lines = [
    `السلام علیکم ورحمة الله وبركاته!`,
    `${args.madrasaName} — جماعت وار حاضری (${args.dateLabel}):`,
    ``,
    ...args.rows.map((r) =>
      r.percentage === null
        ? `${r.label}: حاضری نہیں لگی (کل ${urduNumber(r.total)} طلبہ)`
        : `${r.label}: حاضر ${urduNumber(r.present)} از ${urduNumber(r.total)} (${r.percentage.toFixed(1)}٪)`,
    ),
  ];
  return lines.join("\n");
}

/** عطیہ دہندہ کو مجموعی شکریے کا پیغام (15-12-2026) */
export function donorSummaryThanksMessage(args: {
  madrasaName: string;
  personName: string;
  total: number;
  count: number;
}): string {
  return (
    `السلام علیکم ورحمة الله وبركاته! محترم ${args.personName} صاحب، ` +
    `${args.madrasaName} آپ کے تعاون کا تہہ دل سے شکر گزار ہے۔ ` +
    `آپ کی طرف سے اب تک ${args.count} بار کل ${money(args.total)} وصول ہوئے ہیں۔ ` +
    `اللہ تعالیٰ آپ کے مال میں برکت عطا فرمائے اور اسے قبول فرمائے۔ جزاک الله خیرا!`
  );
}
