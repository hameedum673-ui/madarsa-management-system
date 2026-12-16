/**
 * آمدنی کے مجموعے — RPC (get_income_totals، SQL 083) کی شکل کی جانچ
 * اور موجودہ باقی کی تقسیم۔
 *
 * صفحہ پہلے RPC سے چھ عدد منگواتا ہے؛ RPC نہ چلے (SQL 083 ابھی نہیں
 * چلی) تو پرانا رستہ ساری قطاریں منگوا کر یہی مجموعے بناتا ہے۔ دونوں
 * رستوں کے بعد باقی کی تقسیم یہی ایک فنکشن کرتا ہے تاکہ اصول ایک ہی
 * جگہ رہے:
 *   خرچ ترتیب سے منہا ہوتا ہے — پہلے زکوٰۃ، پھر عشر، پھر عطیات،
 *   آخر میں فیس (زکوٰۃ/عشر امانت ہیں، پہلے خرچ ہوں؛ فیس اپنی آمدنی)۔
 *   کل بیلنس صرف اسے دکھتا ہے جسے چاروں مدوں کی اجازت ہو۔
 */

export interface IncomeTotals {
  feesTotal: number | null;
  feesCount: number | null;
  zakatTotal: number | null;
  ushrTotal: number | null;
  donationsTotal: number | null;
  expensesTotal: number;
}

export interface IncomeAllowed {
  income: boolean;
  zakat: boolean;
  ushr: boolean;
  donations: boolean;
}

export interface IncomeRemaining {
  feesRemaining: number | null;
  zakatRemaining: number | null;
  ushrRemaining: number | null;
  donationsRemaining: number | null;
  totalBalance: number | null;
}

/** عدد یا عدد والی عبارت قبول؛ منفی/خراب ہو تو null (ناکامی) */
function parseAmount(value: unknown): number | null | undefined {
  if (value === null) return null;
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

/**
 * RPC کا جواب جانچ کر مجموعے بنائیں۔ شکل ٹھیک نہ ہو تو null —
 * صفحہ پھر پرانے رستے سے مجموعے لے لے گا۔
 * جس مد کی اجازت نہیں اس کا مجموعہ SQL سے null آتا ہے، وہ قبول ہے؛
 * اخراجات کا مجموعہ ہمیشہ عدد ہونا چاہیے۔
 */
export function parseIncomeTotals(data: unknown): IncomeTotals | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const row = data as Record<string, unknown>;
  const feesTotal = parseAmount(row.fees_total);
  const feesCount = parseAmount(row.fees_count);
  const zakatTotal = parseAmount(row.zakat_total);
  const ushrTotal = parseAmount(row.ushr_total);
  const donationsTotal = parseAmount(row.donations_total);
  const expensesTotal = parseAmount(row.expenses_total);
  if (
    feesTotal === undefined ||
    feesCount === undefined ||
    zakatTotal === undefined ||
    ushrTotal === undefined ||
    donationsTotal === undefined ||
    expensesTotal === undefined ||
    expensesTotal === null
  ) {
    return null;
  }
  return {
    feesTotal,
    feesCount,
    zakatTotal,
    ushrTotal,
    donationsTotal,
    expensesTotal,
  };
}

/**
 * موجودہ باقی — خرچ ترتیب سے منہا: زکوٰۃ → عشر → عطیات → فیس۔
 * صرف اجازت والی مدیں حصہ لیتی ہیں؛ جس مد کا مجموعہ null ہو
 * (مثلاً عشر کی میز نہ بنی ہو) وہ "—" دکھے گی اور خرچ نہیں کھائے گی۔
 */
export function allocateIncomeRemaining(
  totals: IncomeTotals,
  allowed: IncomeAllowed,
): IncomeRemaining {
  let expensesLeft = totals.expensesTotal;
  const remainingOf = (total: number | null): number | null => {
    if (total === null) return null;
    const used = Math.min(total, expensesLeft);
    expensesLeft -= used;
    return total - used;
  };
  // ترتیب اہم ہے — اسی ترتیب سے خرچ منہا ہوگا
  const zakatRemaining = allowed.zakat ? remainingOf(totals.zakatTotal) : null;
  const ushrRemaining = allowed.ushr ? remainingOf(totals.ushrTotal) : null;
  const donationsRemaining = allowed.donations
    ? remainingOf(totals.donationsTotal)
    : null;
  const feesRemaining = allowed.income ? remainingOf(totals.feesTotal) : null;
  // کل بیلنس صرف اسے دکھے جسے چاروں مدوں کی اجازت ہو
  const totalBalance =
    allowed.income && allowed.zakat && allowed.ushr && allowed.donations
      ? (totals.feesTotal ?? 0) +
        (totals.zakatTotal ?? 0) +
        (totals.ushrTotal ?? 0) +
        (totals.donationsTotal ?? 0) -
        totals.expensesTotal
      : null;
  return {
    feesRemaining,
    zakatRemaining,
    ushrRemaining,
    donationsRemaining,
    totalBalance,
  };
}
