/**
 * پوری جماعت کے شناختی کارڈ ایک ساتھ (13-12-2026)
 * فہرست والے صفحے کے فلٹر یہاں بھی آتے ہیں — جو جماعت/شعبہ چنا ہو
 * اسی کے سارے کارڈ ایک صفحے پر: پرنٹ ایک ساتھ، ہر کارڈ کی تصویر
 * الگ بھی محفوظ ہوتی ہے۔
 */
import BackButton from "@/components/BackButton";
import PrintButton from "@/components/PrintButton";
import StudentIdCard from "@/components/StudentIdCard";
import SaveImageButton from "@/app/departments/idcards/[id]/SaveImageButton";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import { getActiveClasses } from "@/lib/classes";
import {
  DEPARTMENT_IDS,
  SECTION_IDS,
  getMyMadrasa,
  getMyMadrasaAddress,
  type DepartmentId,
  type SectionId,
  type Student,
} from "@/lib/students";
import { getStudentPhotoUrl } from "@/lib/photos";
import { todayInKarachi } from "@/lib/attendance";
import { getMyLanguage } from "@/lib/language";
import { getAllAcademicYears, type AcademicYear } from "@/lib/academicYears";
import { t } from "@/i18n/dictionary";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function IdCardsBatchPage({
  searchParams,
}: {
  searchParams: Promise<{
    department?: string;
    section?: string;
    class?: string;
    year?: string;
  }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const langP = getMyLanguage();
  const [allowedSections, classes] = await Promise.all([
    getMyAllowedSections(supabase),
    getActiveClasses(supabase),
  ]);

  const rawDepartment = params.department ?? "all";
  const department: DepartmentId | "all" = (
    DEPARTMENT_IDS as string[]
  ).includes(rawDepartment)
    ? (rawDepartment as DepartmentId)
    : "all";

  const rawSection = params.section ?? "all";
  const section: SectionId | "all" =
    (SECTION_IDS as string[]).includes(rawSection) &&
    allowedSections.has(rawSection as SectionId)
      ? (rawSection as SectionId)
      : "all";

  const rawClass = (params.class ?? "all").trim();
  const className: string | "all" =
    rawClass !== "all" && classes.some((c) => c.name === rawClass)
      ? rawClass
      : "all";

  let years: AcademicYear[] = [];
  let yearId: string | "all" = "all";
  let madrasaId: string | null = null;
  try {
    const mine0 = await getMyMadrasa(supabase);
    if (mine0) {
      madrasaId = mine0.madrasaId;
      years = await getAllAcademicYears(supabase, mine0.madrasaId);
      const found = years.find((y) => y.id === (params.year ?? "all").trim());
      if (found) yearId = found.id;
    }
  } catch {
    years = [];
    yearId = "all";
    madrasaId = null;
  }

  let students: Student[] = [];
  let error: unknown = null;
  if (yearId !== "all" && madrasaId) {
    let enrQuery = supabase
      .from("enrollments")
      .select("student_id, class_name, section, department")
      .eq("madrasa_id", madrasaId)
      .eq("academic_year_id", yearId);
    if (section !== "all") enrQuery = enrQuery.eq("section", section);
    if (department !== "all")
      enrQuery = enrQuery.eq("department", department);
    if (className !== "all") enrQuery = enrQuery.eq("class_name", className);
    if (allowedSections.size < 2)
      enrQuery = enrQuery.eq(
        "section",
        [...allowedSections][0] ?? "__none__",
      );
    const { data: enrData, error: enrError } = await enrQuery;
    if (enrError) {
      error = enrError;
    } else {
      const ids = ((enrData ?? []) as { student_id: string }[]).map(
        (r) => r.student_id,
      );
      if (ids.length > 0) {
        const res = await supabase
          .from("students")
          .select("*")
          .eq("status", "active")
          .in("id", ids)
          .order("registration_number", { ascending: true });
        students = (res.data ?? []) as Student[];
        error = res.error;
      }
    }
  } else {
    let query = supabase
      .from("students")
      .select("*")
      .eq("status", "active")
      .order("registration_number", { ascending: true });
    if (section !== "all") query = query.eq("section", section);
    if (department !== "all") query = query.eq("department", department);
    if (className !== "all") query = query.eq("class_name", className);
    if (allowedSections.size < 2)
      query = query.eq("section", [...allowedSections][0] ?? "__none__");
    const res = await query;
    students = (res.data ?? []) as Student[];
    error = res.error;
  }

  const lang = await langP;

  let madrasaName = t(lang, "app.name");
  if (madrasaId) {
    const { data: madrasa } = await supabase
      .from("madrasas")
      .select("name")
      .eq("id", madrasaId)
      .single();
    if (madrasa?.name) madrasaName = madrasa.name as string;
  }
  const madrasaAddress = await getMyMadrasaAddress(supabase);
  const issueDate = formatDate(todayInKarachi());

  const photoUrls = await Promise.all(
    students.map((s) => getStudentPhotoUrl(supabase, s.photo_path)),
  );

  return (
    <div className="module-view open">
      <div className="page-card idcard-batch-page">
        <div className="page-head no-print">
          <BackButton href="/departments/idcards" className="no-print" />
          <h2>{t(lang, "idcards.batch_title")}</h2>
          <span className="page-count">
            {t(lang, "idcards.count_active", {
              n: urduNumber(students.length),
            })}
          </span>
        </div>

        {error ? (
          <p className="empty-state">{t(lang, "common.list_error")}</p>
        ) : students.length === 0 ? (
          <p className="empty-state">{t(lang, "idcards.empty")}</p>
        ) : (
          <>
            <div className="form-actions no-print">
              <PrintButton lang={lang} />
            </div>
            <div className="idcard-batch">
              {students.map((student, i) => {
                const data = {
                  madrasaName,
                  madrasaAddress,
                  photoUrl: photoUrls[i] ?? null,
                  name: student.name,
                  fatherName: student.father_name,
                  registrationNumber: student.registration_number,
                  departmentLabel: t(lang, "dept." + student.department),
                  sectionLabel: t(lang, "section." + student.section),
                  className: student.class_name ?? "—",
                  dateOfBirth: formatDate(student.date_of_birth),
                  guardianPhone: student.guardian_phone ?? "—",
                  issueDate,
                };
                return (
                  <div className="idcard-batch-item" key={student.id}>
                    <StudentIdCard lang={lang} data={data} />
                    <div className="no-print idcard-batch-save">
                      <SaveImageButton lang={lang} data={data} />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
