/**
 * CSV درآمد — آمدنی (فیس، زکوٰۃ، عشر، عطیات)
 * جسے ان میں سے کسی ایک کی بھی اجازت ہو وہ صفحہ کھول سکتا ہے؛
 * ہر قطار کی قسم کی اجازت سرور پر الگ جانچی جاتی ہے۔
 */
import { notFound } from "next/navigation";
import BackButton from "@/components/BackButton";
import FinanceImportForm from "@/components/FinanceImportForm";
import { createClient } from "@/lib/supabase/server";
import { isModuleAllowedForMe } from "@/lib/permissions";
import { getMyMadrasa } from "@/lib/students";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";

export default async function IncomeImportPage() {
  const supabase = await createClient();
  const langP = getMyLanguage();
  const allowed = await Promise.all(
    ["income", "zakat", "ushr", "donations"].map((m) =>
      isModuleAllowedForMe(supabase, m),
    ),
  );
  if (!allowed.some(Boolean)) {
    notFound();
  }
  const mine = await getMyMadrasa(supabase);
  if (!mine) {
    notFound();
  }
  const lang = await langP;

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/income" />
          <h2>{t(lang, "fin_import.income.title")}</h2>
        </div>
        <FinanceImportForm lang={lang} kind="income" />
      </div>
    </div>
  );
}
