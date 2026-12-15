/**
 * مرحلہ 8 — نئی فیس درج کرنے کا صفحہ (سرور صفحہ)
 * صرف فعال طالبات فارم میں آتی ہیں۔
 * میز ابھی نہ بنی ہو (migration 006 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import BackButton from "@/components/BackButton";
import { createClient } from "@/lib/supabase/server";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import FeeForm, { type FeeStudent } from "@/app/departments/income/FeeForm";
import type { FeeScheduleEntry } from "@/lib/feeSchedule";
import { getMyAllowedSections } from "@/lib/permissions";
import type { SectionId } from "@/lib/students";

export default async function NewFeePage() {
  const supabase = await createClient();
  const lang = await getMyLanguage();
  let { data, error } = await supabase
    .from("students")
    .select(
      "id, name, father_name, registration_number, class_name, department, fee_discount, section",
    )
    .eq("status", "active")
    .order("name", { ascending: true });
  if (error && (error as { code?: string }).code !== "42P01") {
    // SQL 079 نہ چلی ہو تو رعایت کے بغیر فہرست لے لیں
    ({ data, error } = await supabase
      .from("students")
      .select("id, name, father_name, registration_number, class_name, department, section")
      .eq("status", "active")
      .order("name", { ascending: true }) as unknown as { data: typeof data; error: typeof error });
  }

  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";
  // صرف اجازت والے شعبے (بنین/بنات) کے طلبہ فارم میں آئیں
  const allowedSections = await getMyAllowedSections(supabase);
  const students = ((data ?? []) as (FeeStudent & {
    section?: string | null;
  })[]).filter((s) =>
    allowedSections.has((s.section ?? "banat") as SectionId),
  );

  // مرحلہ 37 — طے شدہ فیس (میز نہ بنی ہو تو خالی — رقم ہاتھ سے لکھی جائے گی)
  let schedule: FeeScheduleEntry[] = [];
  try {
    const { data: scheduleData } = await supabase
      .from("fee_schedule")
      .select("department, class_name, amount")
      .eq("status", "active");
    schedule = (scheduleData ?? []) as FeeScheduleEntry[];
  } catch {
    schedule = [];
  }

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/income/fees" />
          <h2>{t(lang, "fees.new_title")}</h2>
        </div>

        {tableMissing ? (
          <p className="empty-state">
{t(lang, "fees.table_missing")}
          </p>
        ) : error ? (
<p className="empty-state">{t(lang, "fees.form_error")}</p>
        ) : students.length === 0 ? (
          <p className="empty-state">
{t(lang, "fees.no_students")}
          </p>
        ) : (
          <FeeForm students={students} schedule={schedule} lang={lang} />
        )}

      </div>
    </div>
  );
}
