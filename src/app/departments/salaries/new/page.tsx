/**
 * مرحلہ 50 — نئی تنخواہ (سرور صفحہ، صرف ایڈمن)
 */
import BackButton from "@/components/BackButton";
import { redirect } from "next/navigation";
import SalaryPaymentForm from "@/app/departments/salaries/SalaryPaymentForm";
import { addSalaryPayment } from "@/app/departments/salaries/actions";
import { getSalaryPersons } from "@/app/departments/salaries/people";
import { createClient } from "@/lib/supabase/server";
import { getMyMadrasa } from "@/lib/students";
import { isMadrasaOwner } from "@/lib/approval";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { currentMonthInKarachi, isValidMonth } from "@/lib/fees";
import { getSalaryCalendar } from "@/lib/salaryCalendar";
import { currentHijriMonth, isValidHijriMonth } from "@/lib/hijri";

export default async function NewSalaryPage({
  searchParams,
}: {
  searchParams: Promise<{ person?: string; month?: string; hmonth?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const lang = await getMyLanguage();
  // حصہ 4 کی درستگی — تنخواہیں مدرسے کے مالک کے لیے ہیں (سپر ایڈمن ہونا ضروری نہیں)
  if (!(await isMadrasaOwner(supabase))) {
    redirect("/");
  }
  const mine = await getMyMadrasa(supabase);
  if (!mine) redirect("/login");

  const persons = await getSalaryPersons(supabase, mine.madrasaId);
  // مرحلہ 80 — ہر شخص کی باقی پیشگی (میز نہ بنی ہو تو 0، فارم ویسے ہی چلے گا)
  const { data: advRows } = await supabase
    .from("salary_advances")
    .select("person_type, person_id, amount, deducted_amount")
    .eq("madrasa_id", mine.madrasaId)
    .eq("status", "active");
  const outstanding = new Map<string, number>();
  for (const a of (advRows ?? []) as {
    person_type: string;
    person_id: string;
    amount: number;
    deducted_amount: number;
  }[]) {
    const key = `${a.person_type}:${a.person_id}`;
    outstanding.set(
      key,
      (outstanding.get(key) ?? 0) + Math.max(0, a.amount - a.deducted_amount),
    );
  }
  for (const p of persons)
    p.outstanding_advance = outstanding.get(`${p.type}:${p.id}`) ?? 0;
  const rawPerson = params.person ?? "";
  const initialPerson =
    persons.some((p) => `${p.type}:${p.id}` === rawPerson) ? rawPerson : "";
  const initialMonth = isValidMonth(params.month ?? "")
    ? (params.month as string)
    : currentMonthInKarachi();
  // مرحلہ 87 — ہجری حالت میں موجودہ ہجری مہینہ پہلے سے بھرا آئے گا
  const setting = await getSalaryCalendar(supabase, mine.madrasaId);
  const hijriMode = setting.calendar === "hijri";
  const initialHijriMonth = isValidHijriMonth(params.hmonth ?? "")
    ? (params.hmonth as string)
    : currentHijriMonth(setting.hijriOffset);

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/salaries" />
          <h2>{t(lang, "salaries.new_title")}</h2>
        </div>
        {persons.length === 0 ? (
          <p className="empty-state">
            {t(lang, "salaries.empty_persons")}
          </p>
        ) : (
          <SalaryPaymentForm
            action={addSalaryPayment}
            persons={persons}
            initialPerson={initialPerson}
            initialMonth={initialMonth}
            hijriMode={hijriMode}
            initialHijriMonth={initialHijriMonth}
            lang={lang}
          />
        )}
      </div>
    </div>
  );
}
