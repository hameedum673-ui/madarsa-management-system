/**
 * عدد پڑھنا — اردو/عربی ہندسے بھی چلیں۔
 *
 * اردو کی بورڈ سے لکھی رقم/نمبر (۸۵، ٩٠، ۱٬۰۰۰) سرور پر
 * Number() سے NaN بن جاتے تھے اور اندراج رد ہو جاتا تھا۔
 * یہ مددگار ہندسے عام شکل (0-9) میں بدل کر، ہزار والے کوما
 * (، ٬) اور خالی جگہیں ہٹا کر عدد دیتا ہے۔ خالی یا غلط
 * لکھائی پر NaN — تاکہ ہر جگہ کی موجودہ جانچ (پورا عدد،
 * کم سے کم/زیادہ سے زیادہ حد) ویسے ہی غلطی دے۔
 */

/** اردو (۰-۹) اور عربی (٠-٩) ہندسے عام ہندسوں (0-9) میں بدلیں */
export function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/**
 * فارم/CSV سے آیا عدد پڑھیں: "۸۵" → 85، "۱٬۰۰۰" → 1000،
 * "1,000" → 1000، "۱۲٫۵" → 12.5۔ خالی/غلط → NaN۔
 */
export function parseNumber(
  value: string | number | null | undefined,
): number {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return NaN;
  const cleaned = normalizeDigits(value)
    .replace(/٫/g, ".") // عربی اعشاریہ نشان
    .replace(/[,٬\s]/g, "") // ہزار کے کوما اور خالی جگہیں
    .trim();
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(cleaned)) return NaN;
  return Number(cleaned);
}
