/**
 * مرحلہ 4 — طالبہ کی تفصیل اور تبدیلی کا صفحہ
 * RLS یقین دلاتی ہے کہ صرف اپنے مدرسے کی طالبہ کھل سکتی ہے۔
 */
import BackButton from "@/components/BackButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  getMyMadrasa,
  getMyMadrasaName,
  getMyMadrasaAddress,
  type Student,
} from "@/lib/students";
import StudentForm from "@/app/departments/students/StudentForm";
import PastEnrollmentForm from "@/app/departments/students/[id]/PastEnrollmentForm";
import CurrentYearEnrollButton from "@/app/departments/students/[id]/CurrentYearEnrollButton";
import { updateStudent } from "@/app/departments/students/actions";
import { getActiveClasses } from "@/lib/classes";
import {
  getCurrentAcademicYear,
  getPastAcademicYears,
  getStudentPastEnrollments,
} from "@/lib/academicYears";
import { isModuleAllowedForMe } from "@/lib/permissions";
import { getMyLanguage } from "@/lib/language";
import { studentStatusLabel, t } from "@/i18n/dictionary";
import { getStudentExamHistory } from "@/lib/exams";
import { getStudentPhotoUrl } from "@/lib/photos";
import StudentHistory from "@/app/departments/students/[id]/StudentHistory";
import {
  getMadrasaNameForMessage,
  messagePhone,
  welcomeMessage,
  whatsappLink,
} from "@/lib/whatsapp";
import StudentFeeHistory, {
  type FeeHistoryRow,
} from "@/app/departments/students/[id]/StudentFeeHistory";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function StudentDetailPage({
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

  if (error || !data) {
    notFound();
  }

  const student = data as Student;
  // رفتار — آزاد سوالات اکٹھے؛ مرحلہ 54: بند شعبے کا ریکارڈ نہیں کھلے گا
  const [allowedSections, classes, lang, photoUrl] = await Promise.all([
    getMyAllowedSections(supabase),
    getActiveClasses(supabase),
    langP,
    getStudentPhotoUrl(supabase, student.photo_path),
  ]);
  if (!allowedSections.has(student.section)) notFound();

  // پرانے سال — صرف اسی مدرسے کے؛ میز نہ ہو تو خالی (صفحہ نہیں ٹوٹے گا)
  let pastYears: Awaited<ReturnType<typeof getPastAcademicYears>> = [];
  let pastEnrollments: Awaited<
    ReturnType<typeof getStudentPastEnrollments>
  > = [];
  let canEnrollPast = false;
  // موجودہ سال — صرف اس صورت میں بٹن دکھے گا جب اندراج نہ ہو
  let currentYear: Awaited<ReturnType<typeof getCurrentAcademicYear>> = null;
  let hasCurrentEnrollment = false;
  // نتائج کی تاریخ — صرف اسی طالبہ کے؛ نہ ملے تو خالی (صفحہ نہیں ٹوٹے گا)
  let history: Awaited<ReturnType<typeof getStudentExamHistory>> = [];
  // فیس کی تاریخ — صرف اسے دکھے گی جسے آمدنی (فیس) کی اجازت ہے
  let fees: FeeHistoryRow[] = [];
  let showFees = false;
  try {
    const mine = await getMyMadrasa(supabase);
    // رفتار — سال، اندراج، نتائج اور اجازتیں سب آزاد ہیں، اکٹھے لائیں
    const [py, pe, cy, hist, canEnroll, feesAllowed] = await Promise.all([
      mine ? getPastAcademicYears(supabase, mine.madrasaId) : Promise.resolve([]),
      mine
        ? getStudentPastEnrollments(supabase, mine.madrasaId, student.id)
        : Promise.resolve([]),
      mine ? getCurrentAcademicYear(supabase, mine.madrasaId) : Promise.resolve(null),
      mine
        ? getStudentExamHistory(supabase, mine.madrasaId, student.id)
        : Promise.resolve([]),
      isModuleAllowedForMe(supabase, "students"),
      isModuleAllowedForMe(supabase, "income"),
    ]);
    pastYears = py;
    pastEnrollments = pe;
    currentYear = cy;
    history = hist;
    canEnrollPast = canEnroll;
    showFees = feesAllowed;
    // یہ دونوں اوپر کے جواب پر منحصر ہیں، مگر آپس میں آزاد ہیں
    const [curEnrollRes, feeRes] = await Promise.all([
      currentYear
        ? supabase
            .from("enrollments")
            .select("id")
            .eq("student_id", student.id)
            .eq("academic_year_id", currentYear.id)
            .limit(1)
        : Promise.resolve({ data: null }),
      showFees && mine
        ? supabase
            .from("fee_payments")
            .select(
              "id, receipt_number, fee_month, amount, payment_date, payment_method, status",
            )
            .eq("madrasa_id", mine.madrasaId)
            .eq("student_id", student.id)
            .order("fee_month", { ascending: false })
            .order("payment_date", { ascending: false })
        : Promise.resolve({ data: null }),
    ]);
    hasCurrentEnrollment = (curEnrollRes.data ?? []).length > 0;
    fees = (feeRes.data ?? []) as FeeHistoryRow[];
  } catch {
    pastYears = [];
    pastEnrollments = [];
    canEnrollPast = false;
    currentYear = null;
    hasCurrentEnrollment = false;
    history = [];
    fees = [];
    showFees = false;
  }

  // خوش آمدید کا WhatsApp — نمبر درست نہ ہو تو بٹن ہی نہیں آئے گا
  const welcomePhone =
    student.status === "active"
      ? messagePhone(student.guardian_phone, student.whatsapp_number)
      : null;
  const welcomeLink = welcomePhone
    ? whatsappLink(
        welcomePhone,
        welcomeMessage({
          madrasaName: await getMadrasaNameForMessage(supabase),
          studentName: student.name,
          className: student.class_name ?? "—",
          registrationNumber: student.registration_number,
        }),
      )
    : null;

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/students" />
          <h2>
            {student.name} — {student.registration_number}
          </h2>
          <span
            className={`badge${student.status === "withdrawn" ? " badge-withdrawn" : ""}`}
          >
            {studentStatusLabel(lang, student.status, student.section)}
          </span>
        </div>

        {welcomeLink ? (
          <div className="form-actions no-print">
            <a
              className="btn-whatsapp"
              href={welcomeLink}
              target="_blank"
              rel="noreferrer"
            >
              {t(lang, "schedule.whatsapp_send")}
            </a>
          </div>
        ) : null}

        <div className="detail-rows no-print">
          {photoUrl ? (
            <div className="row">
              <span>{t(lang, "student.photo.col")}</span>
              <span>
                <img className="photo-preview" src={photoUrl} alt="" />
              </span>
            </div>
          ) : null}
          <div className="row">
            <span>{t(lang, "col.reg")}</span>
            <span>{student.registration_number}</span>
          </div>
          <div className="row">
            <span>{t(lang, "col.father")}</span>
            <span>{student.father_name}</span>
          </div>
          <div className="row">
            <span>{t(lang, "col.dept")}</span>
            <span>{t(lang, `dept.${student.department}`)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "students.section_filter")}</span>
            <span>{t(lang, `section.${student.section}`)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "col.class")}</span>
            <span>{student.class_name ?? "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.detail.admission_type")}</span>
            <span>{t(lang, `admission.type.${student.admission_type}`)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.detail.admission_date")}</span>
            <span>{formatDate(student.admission_date)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.form.dob")}</span>
            <span>{formatDate(student.date_of_birth)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.detail.guardian")}</span>
            <span>{student.guardian_name ?? "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.form.phone")}</span>
            <span dir="ltr">{student.guardian_phone ?? "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.form.whatsapp")}</span>
            <span dir="ltr">{student.whatsapp_number ?? "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.form.address")}</span>
            <span>{student.address ?? "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.form.district")}</span>
            <span>{student.district ?? "—"}</span>
          </div>
          {Number(student.fee_discount ?? 0) > 0 ? (
            <div className="row">
              <span>{t(lang, "student.form.fee_discount")}</span>
              <span>
                {t(lang, "common.money", {
                  n: urduNumber(Number(student.fee_discount)),
                })}
              </span>
            </div>
          ) : null}
        </div>

        <div className="no-print">
          <h3 className="form-section-title">{t(lang, "student.detail.edit_title")}</h3>
          <StudentForm
            initial={student}
            existingPhotoUrl={photoUrl}
            action={updateStudent.bind(null, student.id)}
            submitLabel={t(lang, "student.form.update")}
            cancelHref="/departments/students"
            showStatus
            classes={classes}
            lang={lang}
          />

          {canEnrollPast ? (
            <>
              <h3 className="form-section-title">
                {t(lang, "student.past_enroll.title")}
              </h3>
              <PastEnrollmentForm
                lang={lang}
                studentId={student.id}
                pastYears={pastYears}
                classes={classes}
                department={student.department}
                section={student.section}
                existing={pastEnrollments}
              />
            </>
          ) : null}

          {canEnrollPast && currentYear && !hasCurrentEnrollment ? (
            <>
              <h3 className="form-section-title">
                {t(lang, "student.current_enroll.title")}
              </h3>
              <CurrentYearEnrollButton
                lang={lang}
                studentId={student.id}
                yearLabel={currentYear.label}
              />
            </>
          ) : null}
        </div>

        <StudentHistory
          lang={lang}
          studentName={student.name}
          regNo={student.registration_number}
          groups={history}
          madrasaName={
            (await getMyMadrasaName(supabase)) ?? t(lang, "app.name")
          }
          madrasaAddress={await getMyMadrasaAddress(supabase)}
        />

        {showFees ? <StudentFeeHistory lang={lang} fees={fees} /> : null}

      </div>
    </div>
  );
}
