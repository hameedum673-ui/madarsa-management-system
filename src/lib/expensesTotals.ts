/**
 * اخراجات کا کل خرچ — RPC (get_expenses_total، SQL 084) کے جواب کی
 * جانچ اور پرانے رستے کی جمع۔
 *
 * صفحہ پہلے RPC سے ایک عدد منگواتا ہے؛ RPC نہ چلے (SQL 084 ابھی
 * نہیں چلی) یا شکل ٹھیک نہ ہو تو پرانا رستہ ساری قطاریں منگوا کر
 * یہی جمع کرتا ہے۔ اصول دونوں میں ایک ہے: صرف فعال خرچ، چنے ہوئے
 * مہینے/شعبے کا۔
 */

/** RPC کا جواب جانچیں — عدد نہ ہو یا منفی ہو تو null (پرانا رستہ چلے گا) */
export function parseExpensesTotal(data: unknown): number | null {
  const n =
    typeof data === "number"
      ? data
      : typeof data === "string" && data.trim() !== ""
        ? Number(data)
        : NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/** پرانا رستہ — قطاروں کی رقم جمع کریں (خالی رقم 0 مانی جائے گی) */
export function sumExpenseAmounts(
  rows: { amount: number | null }[] | null | undefined,
): number {
  return (rows ?? []).reduce((sum, r) => sum + (r.amount ?? 0), 0);
}
