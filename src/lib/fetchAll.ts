/**
 * PostgREST کی 1000 قطاروں والی حد کا حل (15-12-2026)
 *
 * Supabase/PostgREST ایک سوال میں زیادہ سے زیادہ 1000 قطاریں دیتا ہے —
 * اس سے زیادہ ہوں تو باقی خاموشی سے رہ جاتی ہیں اور مجموعے، رپورٹیں
 * اور بیک اپ غلط (کم) ہو جاتے ہیں، کوئی غلطی بھی نہیں آتی۔
 *
 * fetchAllRows وہی سوال 1000، 1000 کے حصوں میں (.range) بار بار
 * پوچھتا ہے جب تک آخری حصہ 1000 سے کم نہ آ جائے، اور ساری قطاریں
 * جوڑ کر واپس کرتا ہے۔ سوال بنانے والا فنکشن (factory) اس لیے لیا
 * جاتا ہے کہ ہر حصے کے لیے نیا سوال بنے — فلٹر اور ترتیب ہر بار
 * ویسے ہی لگتے ہیں جیسے اصل سوال میں تھے۔
 *
 * جواب کی شکل وہی ہے جو Supabase دیتا ہے ({ data, error }) تاکہ
 * بلانے والا کوڈ ویسا ہی رہے۔ کسی حصے میں غلطی آئے تو وہیں رک کر
 * اب تک آئی قطاریں اور وہ غلطی واپس ہوتی ہے — جیسے پہلے غلطی پر
 * خالی/جزوی ڈیٹا ملتا تھا، ویسا ہی رویہ رہتا ہے۔
 */

/** ایک حصے میں کتنی قطاریں — PostgREST کی طے شدہ حد */
export const FETCH_ALL_PAGE_SIZE = 1000;

export interface FetchAllError {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}

export interface FetchAllResult<T> {
  data: T[];
  error: FetchAllError | null;
}

/** وہ سوال جس پر .range لگ سکے (Supabase کا query builder) */
export interface RangeQuery<T> {
  range(
    from: number,
    to: number,
  ): PromiseLike<{ data: T[] | null; error: FetchAllError | null }>;
}

export async function fetchAllRows<T>(
  makeQuery: () => RangeQuery<T>,
  pageSize: number = FETCH_ALL_PAGE_SIZE,
): Promise<FetchAllResult<T>> {
  const size =
    Number.isInteger(pageSize) && pageSize > 0
      ? pageSize
      : FETCH_ALL_PAGE_SIZE;
  const rows: T[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await makeQuery().range(from, from + size - 1);
    if (error) {
      return { data: rows, error };
    }
    const page = data ?? [];
    rows.push(...page);
    // آخری حصہ پورا نہ ہو تو ڈیٹا ختم — پورا ہو تو اگلا حصہ بھی
    // پوچھا جاتا ہے (ٹھیک 1000 ہوں تو اگلا حصہ خالی آ کر رکے گا)
    if (page.length < size) {
      return { data: rows, error: null };
    }
    from += size;
  }
}
