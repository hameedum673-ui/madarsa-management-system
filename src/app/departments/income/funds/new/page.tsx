/**
 * مرحلہ 49 — ملا ہوا نیا اندراج (سرور صفحہ)
 * "مد" والا ڈبہ بتاتا ہے کہ پیسہ کس مد میں دے رہا ہے — صرف وہ مد
 * نظر آئیں گی جن کی اجازت ہے۔
 */
import BackButton from "@/components/BackButton";
import { redirect } from "next/navigation";
import FundsForm from "@/app/departments/income/funds/FundsForm";
import { addFundRecord } from "@/app/departments/income/funds/actions";
import { createClient } from "@/lib/supabase/server";
import { isAppAdmin } from "@/lib/approval";
import { FUND_CATEGORIES, type FundCategory } from "@/lib/funds";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";

export default async function NewFundPage() {
  const supabase = await createClient();
  const lang = await getMyLanguage();
  const admin = await isAppAdmin(supabase);

  let allowedFunds: FundCategory[] = [...FUND_CATEGORIES];
  if (!admin) {
    // رفتار: تینوں اجازتیں ایک ساتھ — پہلے ایک کے بعد ایک تھیں
    const [{ data: zAllowed }, { data: uAllowed }, { data: dAllowed }] =
      await Promise.all([
        supabase.rpc("my_module_allowed", { p_module: "zakat" }),
        supabase.rpc("my_module_allowed", { p_module: "ushr" }),
        supabase.rpc("my_module_allowed", { p_module: "donations" }),
      ]);
    allowedFunds = [];
    if (zAllowed !== false) allowedFunds.push("zakat");
    if (uAllowed !== false) allowedFunds.push("ushr");
    if (dAllowed !== false) allowedFunds.push("sadaqah", "other");
    // ترتیب: صدقات، زکوٰۃ، عشر، دیگر
    allowedFunds.sort(
      (a, b) =>
        FUND_CATEGORIES.indexOf(a) - FUND_CATEGORIES.indexOf(b),
    );
  }

  // تینوں کی اجازت نہیں ہے → ڈیش بورڈ پر واپس
  if (allowedFunds.length === 0) {
    redirect("/");
  }

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/income/funds" />
          <h2>{t(lang, "funds.new_title")}</h2>
        </div>
        <FundsForm action={addFundRecord} allowedFunds={allowedFunds} lang={lang} />
      </div>
    </div>
  );
}
