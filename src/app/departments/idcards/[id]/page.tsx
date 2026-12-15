/**
 * مرحلہ 12 — ایک طالبہ کا شناختی کارڈ (سرور صفحہ)
 * کارڈ طلبہ کی موجودہ میز سے بنتا ہے — نام ایک جگہ بدلیں تو کارڈ پر بھی
 * نیا نام آتا ہے، کیونکہ نام کہیں نقل نہیں کیا جاتا۔
 * کارڈ پروفیشنل آڑا ہے (86×54، اردو/عربی RTL)؛ "تصویر محفوظ کریں" سے کارڈ PNG
 * تصویر کے طور پر محفوظ ہوتا ہے — کوئی PDF نہیں بنتا۔
 * خارج شدہ طالبہ کا کارڈ نہیں بنتا۔
 */
import BackButton from "@/components/BackButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  getMyMadrasa, getMyMadrasaAddress,
  type Student,
} from "@/lib/students";
import { todayInKarachi } from "@/lib/attendance";
import { getStudentPhotoUrl } from "@/lib/photos";
import SaveImageButton from "@/app/departments/idcards/[id]/SaveImageButton";
import StudentIdCard from "@/components/StudentIdCard";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { urduDateFromDate } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function IdCardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const langP = getMyLanguage();

  const { data, error } = await supabase
    .from("students")
    .select("*")
    .eq("id", id)
    .single();

  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";
  const lang = await langP;
  if (tableMissing) {
    return (
      <div className="module-view open">
        <div className="page-card">
          <div className="back-arrow-row">
            <BackButton href="/departments/idcards" />
          </div>
          <p className="empty-state">{t(lang, "students.table_missing")}</p>
        </div>
      </div>
    );
  }
  if (error || !data) notFound();

  const student = data as Student;
  // مرحلہ 54 — بند شعبے کا ریکارڈ نہیں کھلے گا
  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has(student.section)) notFound();

  if (student.status === "withdrawn") {
    return (
      <div className="module-view open">
        <div className="page-card">
          <div className="page-head">
            <BackButton href="/departments/idcards" />
            <h2>{t(lang, "idcard.title")}</h2>
          </div>
          <p className="empty-state">{t(lang, "idcard.withdrawn")}</p>
        </div>
      </div>
    );
  }

  // مدرسے کا نام کارڈ پر دکھانے کے لیے
  let madrasaName = t(lang, "app.name");
  const mine = await getMyMadrasa(supabase);
  if (mine) {
    const { data: madrasa } = await supabase
      .from("madrasas")
      .select("name")
      .eq("id", mine.madrasaId)
      .single();
    if (madrasa?.name) madrasaName = madrasa.name as string;
  }
  // مدرسے کا پتہ اپنے عمومی ریکارڈ سے — نہ ہو تو null
  const madrasaAddress = await getMyMadrasaAddress(supabase);
  // طالب علم کی تصویر — ہو تو دستخط شدہ لنک، نہ ہو تو null
  const photoUrl = await getStudentPhotoUrl(supabase, student.photo_path);

  const issueDate = formatDate(todayInKarachi());

  return (
    <div className="module-view open">
      <div className="page-card idcard-page">
        <div className="page-head no-print">
          <BackButton href="/departments/idcards" className="no-print" />
          <h2>{t(lang, "idcard.title")}</h2>
          <span className="page-count">{student.registration_number}</span>
        </div>

        <StudentIdCard
          lang={lang}
          data={{
            madrasaName,
            madrasaAddress,
            photoUrl,
            name: student.name,
            fatherName: student.father_name,
            registrationNumber: student.registration_number,
            departmentLabel: t(lang, "dept." + student.department),
            sectionLabel: t(lang, "section." + student.section),
            className: student.class_name ?? "—",
            dateOfBirth: formatDate(student.date_of_birth),
            guardianPhone: student.guardian_phone ?? "—",
            issueDate,
          }}
        />

        <div className="form-actions no-print">
          <SaveImageButton
            lang={lang}
            data={{
              madrasaName,
              madrasaAddress,
              photoUrl,
              name: student.name,
              fatherName: student.father_name,
              registrationNumber: student.registration_number,
              departmentLabel: t(lang, "dept." + student.department),
              sectionLabel: t(lang, "section." + student.section),
              className: student.class_name ?? "—",
              dateOfBirth: formatDate(student.date_of_birth),
              guardianPhone: student.guardian_phone ?? "—",
              issueDate,
            }}
          />
        </div>
      </div>
    </div>
  );
}
