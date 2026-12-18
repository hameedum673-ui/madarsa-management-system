/**
 * مرحلہ 13 — عملے کی تفصیل اور تبدیلی کا صفحہ
 * RLS یقین دلاتی ہے کہ صرف اپنے مدرسے کا عملہ کھل سکتا ہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import { isMadrasaOwner } from "@/lib/approval";
import { getMyMadrasa } from "@/lib/students";
import {
  buildTeacherAttendanceHistory,
  type AttendanceStatus,
  type TeacherAttendanceHistory,
} from "@/lib/attendance";
import StaffHistory from "@/app/departments/staff/[id]/StaffHistory";
import type { SalaryHistoryRow } from "@/app/departments/teachers/[id]/TeacherHistory";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import type { StaffMember } from "@/lib/staff";
import StaffForm from "@/app/departments/staff/StaffForm";
import { updateStaff } from "@/app/departments/staff/actions";
import { getTeacherPhotoUrl } from "@/lib/photos";
import {
  getMadrasaNameForMessage,
  messagePhone,
  personContactMessage,
  whatsappLink,
} from "@/lib/whatsapp";
import { urduDateFromDate } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function StaffDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const langP = getMyLanguage();
  const { data, error } = await supabase
    .from("staff")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !data) {
    notFound();
  }

  const member = data as StaffMember;
  // مرحلہ 54 — بند شعبے کا ریکارڈ نہیں کھلے گا
  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has(member.section)) notFound();
  const lang = await langP;
  const memberPhotoUrl = await getTeacherPhotoUrl(supabase, member.photo_path);

  // عملے کی تاریخ — حاضری سب کو، تنخواہیں صرف مالک کے لیے
  // (تنخواہوں والا صفحہ بھی صرف مالک کا ہے)؛ نہ ملے تو خالی
  let att: TeacherAttendanceHistory = {
    months: [],
    recent: [],
    present: 0,
    absent: 0,
    leave: 0,
    sick: 0,
    total: 0,
    percentage: 0,
  };
  let salaries: SalaryHistoryRow[] = [];
  let showSalaries = false;
  try {
    const mine = await getMyMadrasa(supabase);
    if (mine) {
      const attFirst = await supabase
        .from("staff_attendance")
        .select("date, status, check_in, check_out")
        .eq("madrasa_id", mine.madrasaId)
        .eq("staff_id", member.id);
      // SQL 088 سے پہلے — وقت والے کھیت نہیں ہیں
      const attData = attFirst.error
        ? (
            await supabase
              .from("staff_attendance")
              .select("date, status")
              .eq("madrasa_id", mine.madrasaId)
              .eq("staff_id", member.id)
          ).data
        : attFirst.data;
      att = buildTeacherAttendanceHistory(
        (attData ?? []) as {
          date: string;
          status: AttendanceStatus;
          check_in?: string | null;
          check_out?: string | null;
        }[],
      );
    }
    showSalaries = await isMadrasaOwner(supabase);
    if (showSalaries && mine) {
      const salFirst = await supabase
        .from("salary_payments")
        .select("salary_month, hijri_month, payment_date, amount, advance_deduction, payment_method, status")
        .eq("madrasa_id", mine.madrasaId)
        .eq("person_type", "staff")
        .eq("person_id", member.id)
        .order("salary_month", { ascending: false });
      let salData = salFirst.data as SalaryHistoryRow[] | null;
      if (salFirst.error) {
        // SQL 087 سے پہلے — ہجری مہینے والا کھیت نہیں ہے
        const salSecond = await supabase
          .from("salary_payments")
          .select("salary_month, payment_date, amount, advance_deduction, payment_method, status")
          .eq("madrasa_id", mine.madrasaId)
          .eq("person_type", "staff")
          .eq("person_id", member.id)
          .order("salary_month", { ascending: false });
        salData = salSecond.data as SalaryHistoryRow[] | null;
        if (salSecond.error) {
          // SQL 080 سے پہلے — کٹوتی والا کھیت بھی نہیں ہے
          salData = (await supabase
            .from("salary_payments")
            .select("salary_month, payment_date, amount, payment_method, status")
            .eq("madrasa_id", mine.madrasaId)
            .eq("person_type", "staff")
            .eq("person_id", member.id)
            .order("salary_month", { ascending: false })).data as SalaryHistoryRow[] | null;
        }
      }
      salaries = (salData ?? []) as SalaryHistoryRow[];
    }
  } catch {
    att = {
      months: [],
    recent: [],
      present: 0,
      absent: 0,
      leave: 0,
      sick: 0,
      total: 0,
      percentage: 0,
    };
    salaries = [];
    showSalaries = false;
  }

  // WhatsApp رابطہ — نمبر درست نہ ہو تو بٹن ہی نہیں آئے گا
  const contactPhone = messagePhone(null, member.phone);
  const contactLink = contactPhone
    ? whatsappLink(
        contactPhone,
        personContactMessage({
          madrasaName: await getMadrasaNameForMessage(supabase),
          personName: member.name,
        }),
      )
    : null;

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/staff" />
          <h2>{member.name}</h2>
          <span
            className={`badge${member.status === "withdrawn" ? " badge-withdrawn" : ""}`}
          >
            {t(lang, `person.status.${member.status}`)}
          </span>
          <span className="spacer" />
          <Link className="btn-ghost" href={`/departments/idcards/staff/${member.id}`}>
            {t(lang, "idcard.make")}
          </Link>
          {contactLink ? (
            <a
              className="btn-whatsapp"
              href={contactLink}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp
            </a>
          ) : null}
        </div>

        {memberPhotoUrl ? (
          <img className="photo-preview" src={memberPhotoUrl} alt="" />
        ) : null}

        <div className="detail-rows">
          <div className="row">
            <span>{t(lang, "col.father")}</span>
            <span>{member.father_name}</span>
          </div>
          <div className="row">
            <span>{t(lang, "col.dept")}</span>
            <span>{t(lang, `dept.${member.department}`)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "students.section_filter")}</span>
            <span>{t(lang, `section.${member.section}`)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "col.position_work")}</span>
            <span>{member.position ?? "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "teacher.detail.joining")}</span>
            <span>{formatDate(member.joining_date)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "teacher.form.phone")}</span>
            <span dir="ltr">{member.phone ?? "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "teacher.form.cnic")}</span>
            <span dir="ltr">{member.cnic ?? "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "teacher.form.qualification")}</span>
            <span>{member.qualification ?? "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.form.address")}</span>
            <span>{member.address ?? "—"}</span>
          </div>
        </div>

        <h3 className="form-section-title">{t(lang, "student.detail.edit_title")}</h3>
        <StaffForm
          initial={member}
          action={updateStaff.bind(null, member.id)}
          submitLabel={t(lang, "student.form.update")}
          cancelHref="/departments/staff"
          showStatus
          lang={lang}
          existingPhotoUrl={memberPhotoUrl}
        />

        <StaffHistory
          lang={lang}
          att={att}
          salaries={salaries}
          showSalaries={showSalaries}
        />

      </div>
    </div>
  );
}
