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
  // رفتار: زبان، اجازت والے شعبے اور فیس شیڈول ایک ساتھ شروع —
  // طلبہ کی فہرست شعبے معلوم ہوتے ہی مانگی جاتی ہے تاکہ شعبے کی
  // چھانٹی ڈیٹا بیس میں ہی ہو جائے، سارے طلبہ سرور پر نہ آئیں۔
  const langP = getMyLanguage();
  const allowedSectionsP = getMyAllowedSections(supabase);
  const scheduleP: Promise<FeeScheduleEntry[]> = (async () => {
    // مرحلہ 37 — طے شدہ فیس (میز نہ بنی ہو تو خالی — رقم ہاتھ سے لکھی جائے گی)
    try {
      const { data: scheduleData } = await supabase
        .from("fee_schedule")
        .select("department, class_name, amount")
        .eq("status", "active");
      return (scheduleData ?? []) as FeeScheduleEntry[];
    } catch {
      return [];
    }
  })();

  const allowedSections = await allowedSectionsP;

  // شعبے کی چھانٹی سوال میں ہی: شعبہ خالی ہو تو بنات مانا جاتا ہے،
  // اس لیے صرف بنات کی اجازت ہو تو خالی شعبے والے بھی شامل رہیں۔
  const makeStudentsQuery = (columns: string) => {
    let q = supabase
      .from("students")
      .select(columns)
      .eq("status", "active");
    if (allowedSections.size === 1 && allowedSections.has("banat")) {
      q = q.or("section.eq.banat,section.is.null");
    } else if (allowedSections.size === 1 && allowedSections.has("banin")) {
      q = q.eq("section", "banin");
    } else if (allowedSections.size === 0) {
      // کسی شعبے کی اجازت نہیں — کوئی طالب علم نہ آئے
      q = q.eq("section", "__none__");
    }
    return q.order("name", { ascending: true });
  };

  let { data, error } = await makeStudentsQuery(
    "id, name, father_name, registration_number, class_name, department, fee_discount, section",
  );
  if (error && (error as { code?: string }).code !== "42P01") {
    // SQL 079 نہ چلی ہو تو رعایت کے بغیر فہرست لے لیں
    ({ data, error } = (await makeStudentsQuery(
      "id, name, father_name, registration_number, class_name, department, section",
    )) as unknown as { data: typeof data; error: typeof error });
  }

  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";
  // صرف اجازت والے شعبے (بنین/بنات) کے طلبہ فارم میں آئیں
  // (ڈیٹا بیس والی چھانٹی کے بعد یہ دوسری حفاظت ہے)
  const students = ((data ?? []) as unknown as (FeeStudent & {
    section?: string | null;
  })[]).filter((s) =>
    allowedSections.has((s.section ?? "banat") as SectionId),
  );

  const [lang, schedule] = await Promise.all([langP, scheduleP]);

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
