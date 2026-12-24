/**
 * CSV درآمد — اخراجات (اخراجات ماڈیول کی اجازت والا مالک یا عملہ)
 */
import { notFound } from "next/navigation";
import BackButton from "@/components/BackButton";
import FinanceImportForm from "@/components/FinanceImportForm";
import { createClient } from "@/lib/supabase/server";
import { isModuleAllowedForMe } from "@/lib/permissions";
import { getMyMadrasa } from "@/lib/students";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";

export default async function ExpensesImportPage() {
  const supabase = await createClient();
  const langP = getMyLanguage();
  if (!(await isModuleAllowedForMe(supabase, "expenses"))) {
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
          <BackButton href="/departments/expenses" />
          <h2>{t(lang, "fin_import.expenses.title")}</h2>
        </div>
        <FinanceImportForm lang={lang} kind="expenses" />
      </div>
    </div>
  );
}
