/**
 * مرحلہ 50 — تنخواہوں کی اقسام
 * تنخواہ خفیہ معلومات ہے — یہ شعبہ صرف ایڈمن کے لیے ہے۔
 * تنخواہ دیتے ہی اخراجات میں خودکار واؤچر بنتا ہے (قسم "تنخواہ")،
 * اس لیے بیلنس، ماہانہ، سالانہ اور رپورٹس میں تنخواہ خودبخود شامل
 * ہو جاتی ہے — دوہرا حساب نہیں ہوتا۔ غلط ادائیگی حذف نہیں ہوتی —
 * صرف منسوخ ہوتی ہے (اور اس سے جڑا واؤچر بھی)۔
 */
import { formatMonthUrdu, type PaymentMethod } from "@/lib/fees";
import { formatHijriMonth, isValidHijriMonth } from "@/lib/hijri";

/** مرحلہ 87 — تنخواہ کا مہینہ کس حساب سے: عیسوی یا ہجری (عمومی ریکارڈ کا اختیار) */
export type SalaryCalendar = "gregorian" | "hijri";

/**
 * تنخواہ کے مہینے کا نام — ریکارڈ کے اپنے حساب سے۔
 * ہجری ریکارڈ (hijri_month موجود) ہجری نام دکھائے گا، باقی عیسوی —
 * اختیار بعد میں بدل بھی جائے تو پرانا ریکارڈ ویسا ہی دکھائی دے گا۔
 */
export function salaryMonthLabel(
  record: { salary_month: string; hijri_month?: string | null },
  lang: "ur" | "ar" = "ur",
): string {
  if (record.hijri_month && isValidHijriMonth(record.hijri_month))
    return formatHijriMonth(record.hijri_month, lang);
  return formatMonthUrdu(record.salary_month);
}

export type SalaryPersonType = "teacher" | "staff";

export const SALARY_PERSON_TYPES: SalaryPersonType[] = ["teacher", "staff"];

export const SALARY_PERSON_TYPE_LABELS: Record<SalaryPersonType, string> = {
  teacher: "استاد",
  staff: "عملہ",
};

export type SalaryStatus = "active" | "voided";

export const SALARY_STATUS_LABELS: Record<SalaryStatus, string> = {
  active: "ادا شدہ",
  voided: "منسوخ",
};

export interface SalaryPayment {
  id: string;
  madrasa_id: string;
  person_type: SalaryPersonType;
  person_id: string;
  salary_month: string;
  /** مرحلہ 87 — ہجری مہینہ "1447-06"؛ صرف ہجری حالت کی ادائیگی پر، ورنہ خالی */
  hijri_month?: string | null;
  payment_date: string;
  amount: number;
  /** مرحلہ 80 — پیشگی کٹوتی؛ amount کل تنخواہ ہے، ادا شدہ = amount − یہ */
  advance_deduction?: number;
  advance_allocations?: { advance_id: string; amount: number }[];
  payment_method: PaymentMethod;
  note: string | null;
  expense_id: string | null;
  status: SalaryStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** فہرست کے لیے شخص — نام ID سے دیکھا جاتا ہے، نقل نہیں کیا جاتا */
export interface SalaryPerson {
  id: string;
  type: SalaryPersonType;
  name: string;
  monthly_salary: number | null;
  /** مرحلہ 80 — باقی پیشگی (میز نہ بنی ہو تو 0) */
  outstanding_advance?: number;
}
