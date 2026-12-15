/**
 * مرحلہ 80 — تنخواہ پیشگی کا حساب (خالص منطق، جانچ کے قابل)
 * پیشگی دیتے وقت خرچ کا واؤچر بنتا ہے؛ تنخواہ میں کٹوتی ہو تو
 * تنخواہ کا واؤچر صرف باقی (net) رقم کا بنتا ہے — دوہرا حساب نہیں۔
 * کٹوتی سب سے پرانی پیشگی سے پہلے وصول ہوتی ہے؛ تنخواہ منسوخ ہو
 * تو وہی تقسیم واپس لگ کر پیشگی کا بقایا بحال ہو جاتا ہے۔
 */
import type { SalaryPersonType } from "@/lib/salaries";
import type { PaymentMethod } from "@/lib/fees";

export interface SalaryAdvance {
  id: string;
  madrasa_id: string;
  person_type: SalaryPersonType;
  person_id: string;
  amount: number;
  deducted_amount: number;
  advance_date: string;
  payment_method: PaymentMethod;
  note: string | null;
  expense_id: string | null;
  status: "active" | "voided";
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdvanceAllocation {
  advance_id: string;
  amount: number;
}

/** ایک پیشگی کا باقی بقایا */
export function advanceRemaining(a: {
  amount: number;
  deducted_amount: number;
  status: string;
}): number {
  if (a.status !== "active") return 0;
  return Math.max(0, a.amount - a.deducted_amount);
}

/** کل بقایا پیشگی */
export function outstandingTotal(
  advances: { amount: number; deducted_amount: number; status: string }[],
): number {
  return advances.reduce((sum, a) => sum + advanceRemaining(a), 0);
}

/**
 * کٹوتی کی تقسیم — سب سے پرانی پیشگی پہلے۔
 * advances پہلے سے تاریخ کی ترتیب میں ہوں (پرانی پہلے)۔
 * کٹوتی بقایا سے زیادہ ہو تو جتنا بقایا ہے اتنا ہی تقسیم ہوتا ہے۔
 */
export function allocateDeduction(
  advances: { id: string; amount: number; deducted_amount: number; status: string }[],
  deduction: number,
): AdvanceAllocation[] {
  const out: AdvanceAllocation[] = [];
  let left = Math.max(0, Math.floor(deduction));
  for (const a of advances) {
    if (left <= 0) break;
    const remaining = advanceRemaining(a);
    if (remaining <= 0) continue;
    const take = Math.min(remaining, left);
    out.push({ advance_id: a.id, amount: take });
    left -= take;
  }
  return out;
}

/** تنخواہ منسوخ ہونے پر ہر پیشگی کا نیا deducted_amount */
export function restoredDeducted(
  advance: { id: string; deducted_amount: number },
  allocations: AdvanceAllocation[],
): number {
  const back = allocations
    .filter((x) => x.advance_id === advance.id)
    .reduce((sum, x) => sum + x.amount, 0);
  return Math.max(0, advance.deducted_amount - back);
}
