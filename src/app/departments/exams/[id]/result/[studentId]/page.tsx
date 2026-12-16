/**
 * مرحلہ 64 — ایک طالبہ/طالب کا انفرادی نتیجہ کارڈ
 * مرحلہ 65 — کارڈ کی نئی شکل: رسمی کارڈ (وفاق کے انفرادی نتیجے
 * کی ترتیب سے متاثر — وفاق کا نام/لوگو نہیں، ہمارا اپنا مدرسے کا
 * نام اور ہماری اپنی کتاب والی علامت)۔ ڈبل ڈبہ، خانے، نمبروں کی
 * جدول، کل/فیصد/مجموعہ کی پٹی، تقدیر، دستخط مہتمم اور جاری کردہ۔
 * نمبر اور پوزیشن وہی ہیں جو امتحان کی تفصیل والی جدول میں ہیں۔
 */
import BackButton from "@/components/BackButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyLanguage } from "@/lib/language";
import {
  examTypeSectionLabelLang,
  gradeKey,
  t,
} from "@/i18n/dictionary";
import {
  getMadrasaReceiptInfo,
  type SectionId,
  type Student,
} from "@/lib/students";
import {
  summarizeExamResults,
  type Exam,
  type ExamResult,
} from "@/lib/exams";
import { gregorianToHijri } from "@/lib/hijri";
import { LOGO_SVG } from "@/components/icons";
import PrintButton from "@/components/PrintButton";
import ResultCardImageButton, {
  type ResultCardImageData,
} from "@/components/ResultCardImageButton";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";
import {
  gradeForPct,
  parseExamStudentResult,
} from "@/lib/listTotals";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

/** امتحان کی تاریخ سے ہجری سال — "YYYY-MM-DD" سے سیدھا حصے لے کر */
function hijriYearOf(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const parts = dateStr.split("-");
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d) return null;
  return gregorianToHijri(y, m, d).year;
}

export default async function ExamResultPage({
  params,
}: {
  params: Promise<{ id: string; studentId: string }>;
}) {
  const { id, studentId } = await params;
  const supabase = await createClient();
  const langP = getMyLanguage();

  const { data: examData, error: examError } = await supabase
    .from("exams")
    .select("id, madrasa_id, name, exam_date, department, section, exam_type, class_name, subjects")
    .eq("id", id)
    .single();
  if (examError || !examData) {
    notFound();
  }
  const exam = examData as unknown as Exam;

  // مرحلہ 54 — بند شعبے کا امتحان نہیں کھلے گا
  const allowedSections = await getMyAllowedSections(supabase);
  if (exam.section && !allowedSections.has(exam.section)) notFound();

  const { data: studentData, error: studentError } = await supabase
    .from("students")
    .select(
      "id, name, father_name, registration_number, class_name, department, section, date_of_birth, district",
    )
    .eq("id", studentId)
    .eq("madrasa_id", exam.madrasa_id)
    .single();
  if (studentError || !studentData) {
    notFound();
  }
  const student = studentData as Pick<
    Student,
    | "id"
    | "name"
    | "father_name"
    | "registration_number"
    | "class_name"
    | "department"
    | "section"
    | "date_of_birth"
    | "district"
  >;
  // مرحلہ 64 — بند شعبے کی طالبہ کا نتیجہ نہیں کھلے گا
  if (!allowedSections.has((student.section ?? "banat") as SectionId)) {
    notFound();
  }
  // یہ طالبہ اسی شعبے/جماعت کی ہونی چاہیے جس کا امتحان ہے
  if (student.department !== exam.department) notFound();
  if (exam.class_name && student.class_name !== exam.class_name) {
    notFound();
  }

  const subjects = exam.subjects ?? [];
  const totalPossible = subjects.length * 100;

  // رفتار (086): کل، پوزیشن اور اسی طالب علم کے نمبر ایک سوال میں —
  // سارے طلبہ/نمبر نہیں آتے۔ نہ چلے تو نیچے پرانا رستہ چلے گا۔
  const [resultRpc, { data: madrasaData }, lang] = await Promise.all([
    supabase.rpc("get_exam_student_result", {
      p_exam_id: exam.id,
      p_student_id: studentId,
    }),
    // مدرسے کا نام (تفصیل والے صفحے جیسا)
    supabase
      .from("madrasas")
      .select("name")
      .eq("id", exam.madrasa_id)
      .single(),
    langP,
  ]);
  const rpcResult = resultRpc.error
    ? undefined
    : parseExamStudentResult(resultRpc.data);

  let results: ExamResult[];
  let mine:
    | ReturnType<typeof summarizeExamResults> extends Map<string, infer V>
      ? V | undefined
      : never;
  if (rpcResult !== undefined) {
    results = rpcResult
      ? rpcResult.marks.map(
          (m) =>
            ({
              student_id: studentId,
              subject: m.subject,
              marks_obtained: m.marks_obtained,
            }) as ExamResult,
        )
      : [];
    mine = rpcResult
      ? {
          studentId,
          totalObtained: rpcResult.total,
          totalPossible,
          percentage:
            totalPossible > 0
              ? (rpcResult.total / totalPossible) * 100
              : 0,
          grade: gradeForPct(
            totalPossible > 0
              ? (rpcResult.total / totalPossible) * 100
              : 0,
          ),
          position: rpcResult.position,
        }
      : undefined;
  } else {
  // پوزیشن کے لیے اس امتحان کی سب طالبات (تفصیل والے صفحے جیسا)
  // سارے طلبہ اور سارے نمبر حصوں میں — پوزیشن/اوسط 1000 پر نہ رکیں
  const { data: allStudentData } = await fetchAllRows(() => {
    let studentQuery = supabase
      .from("students")
      .select("id")
      .eq("madrasa_id", exam.madrasa_id)
      .eq("department", exam.department)
      .eq("status", "active");
    if (exam.section) {
      studentQuery = studentQuery.eq("section", exam.section);
    }
    if (exam.class_name) {
      studentQuery = studentQuery.eq("class_name", exam.class_name);
    }
    return studentQuery;
  });
  const studentIds = ((allStudentData ?? []) as { id: string }[]).map(
    (s) => s.id,
  );

  const { data: resultData } = await fetchAllRows(() =>
    supabase
      .from("exam_results")
      .select("student_id, subject, marks_obtained")
      .eq("madrasa_id", exam.madrasa_id)
      .eq("exam_id", exam.id),
  );
  results = (resultData ?? []) as ExamResult[];

  const summaries = summarizeExamResults(studentIds, results, totalPossible);
  mine = summaries.get(studentId);
  }

  const madrasaName =
    (madrasaData as { name: string } | null)?.name ?? t(lang, "app.name");

  if (!mine) {
    return (
      <div className="module-view open">
        <div className="page-card">
          <div className="page-head">
            <BackButton href={`/departments/exams/${exam.id}`} />
            <h2>{t(lang, "exam.result.title")}</h2>
          </div>
          <p className="empty-state">
            {t(lang, "exam.result.no_marks", { name: student.name })}
          </p>
        </div>
      </div>
    );
  }

  // اس طالبہ کے ہر مضمون کے نمبر
  const marksBySubject: Record<number, number> = {};
  for (const r of results) {
    if (r.student_id !== studentId) continue;
    const idx = subjects.indexOf(r.subject);
    if (idx < 0) continue;
    marksBySubject[idx] = r.marks_obtained;
  }

  // تصویر (PNG) بھی صارف کی زبان میں — اردو والے لیبل اب الگ نہیں رکھے جاتے
  const sectionLabel = t(lang, "section." + (exam.section ?? "banat"));
  const hijriYear = hijriYearOf(exam.exam_date);
  const gregorianYear = exam.exam_date
    ? Number(exam.exam_date.split("-")[0])
    : null;
  const yearLineLang =
    hijriYear && gregorianYear
      ? t(lang, "exam.result.year_both", {
          h: urduNumber(hijriYear),
          g: urduNumber(gregorianYear),
        })
      : gregorianYear
        ? t(lang, "exam.result.year_greg", {
            g: urduNumber(gregorianYear),
          })
        : "—";
  const dobText = student.date_of_birth
    ? formatDate(student.date_of_birth)
    : "—";
  const classLabelLang =
    exam.class_name ?? t(lang, "exam.form.whole_dept");

  const subjectRows = subjects.map((s, idx) => ({
    serial: urduNumber((idx + 1)),
    name: s,
    marks:
      marksBySubject[idx] === undefined
        ? "—"
        : urduNumber(marksBySubject[idx]),
  }));

  // نام کی طرح پتہ/دستخط/مہر بھی امتحان والے مدرسے کے ہی ہوں —
  // لاگ اِن صارف کسی اور مدرسے کا ہو تو اس کا پتہ/دستخط نہ آئے
  const receiptInfo = await getMadrasaReceiptInfo(supabase, exam.madrasa_id);
  const imageData: ResultCardImageData = {
    madrasaName,
    madrasaAddress: receiptInfo.address,
    examName: exam.name,
    sectionLabel,
    typeSectionLabel: examTypeSectionLabelLang(
      lang,
      exam.exam_type,
      sectionLabel,
    ),
    yearLine: yearLineLang,
    registrationNumber: student.registration_number,
    studentName: student.name,
    fatherName: student.father_name,
    dateOfBirth: dobText,
    classLabel: classLabelLang,
    departmentLabel: t(lang, "dept." + exam.department),
    district: student.district ?? "—",
    examDate: formatDate(exam.exam_date),
    subjects: subjectRows.map(
      (r) => [r.name, r.marks] as [string, string],
    ),
    totalPossible: urduNumber(totalPossible),
    percentage: mine.percentage.toFixed(1),
    obtained: urduNumber(mine.totalObtained),
    grade: t(lang, gradeKey(mine.grade)),
    filename: `result-${student.registration_number}.png`,
    signatureUrl: receiptInfo.signatureUrl,
    stampUrl: receiptInfo.stampUrl,
  };

  return (
    <div className="module-view open">
      <div className="page-card result-card-page">
        <div className="page-head">
          <BackButton href={`/departments/exams/${exam.id}`} />
          <h2>{t(lang, "exam.result.title")}</h2>
          <span className="page-count">{student.registration_number}</span>
        </div>

        <div className="result-card">
          <div className="result-card-inner">
            <div className="result-emblem" aria-hidden="true">
              <span dangerouslySetInnerHTML={{ __html: LOGO_SVG }} />
            </div>
            <div className="result-head-box">{madrasaName}</div>
            {receiptInfo.address ? (
              <p className="result-address">{receiptInfo.address}</p>
            ) : null}
            <p className="result-exam">
              {t(lang, "exam.result.exam_line", {
                name: exam.name,
                info: examTypeSectionLabelLang(
                  lang,
                  exam.exam_type,
                  sectionLabel,
                ),
              })}
            </p>
            <p className="result-year">{yearLineLang}</p>

            <div className="result-fields">
              <div className="result-field full">
                <span className="fl">{t(lang, "col.name")}</span>
                <span className="fv">{student.name}</span>
              </div>
              <div className="result-field full">
                <span className="fl">{t(lang, "exam.result.father")}</span>
                <span className="fv">{student.father_name}</span>
              </div>
              <div className="result-field">
                <span className="fl">{t(lang, "col.reg")}</span>
                <span className="fv">{student.registration_number}</span>
              </div>
              <div className="result-field">
                <span className="fl">{t(lang, "col.class")}</span>
                <span className="fv">{classLabelLang}</span>
              </div>
              <div className="result-field">
                <span className="fl">{t(lang, "exam.result.dob")}</span>
                <span className="fv">{dobText}</span>
              </div>
              <div className="result-field">
                <span className="fl">{t(lang, "exam.result.exam_date")}</span>
                <span className="fv">{formatDate(exam.exam_date)}</span>
              </div>
              <div className="result-field full">
                <span className="fl">{t(lang, "col.dept")}</span>
                <span className="fv">
                  {t(lang, "dept." + exam.department)} — {sectionLabel}
                </span>
              </div>
              <div className="result-field full">
                <span className="fl">{t(lang, "exam.result.district")}</span>
                <span className="fv">{student.district ?? "—"}</span>
              </div>
            </div>

            <h3 className="result-title">
              {t(lang, "exam.result.marks_title")}
            </h3>
            <table className="result-marks">
              <thead>
                <tr>
                  <th>{t(lang, "exam.result.serial")}</th>
                  <th>{t(lang, "exam.result.book")}</th>
                  <th>{t(lang, "exam.result.marks")}</th>
                </tr>
              </thead>
              <tbody>
                {subjectRows.map((r) => (
                  <tr key={r.serial}>
                    <td>{r.serial}</td>
                    <td>{r.name}</td>
                    <td>{r.marks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="result-totals">
              <span>
                {t(lang, "exam.result.total", {
                  n: urduNumber(totalPossible),
                })}
              </span>
              <span>
                {t(lang, "exam.result.percentage", {
                  n: mine.percentage.toFixed(1),
                })}
              </span>
              <span>
                {t(lang, "exam.result.obtained", {
                  n: urduNumber(mine.totalObtained),
                })}
              </span>
            </div>
            <p className="result-grade">
              {t(lang, "exam.result.grade_line", {
                grade: t(lang, gradeKey(mine.grade)),
              })}
            </p>

            <div className="result-signs">
              <div className="result-sign">
                {receiptInfo.signatureUrl ? (
                  <img
                    className="sign-img"
                    src={receiptInfo.signatureUrl}
                    alt=""
                  />
                ) : null}
                <div className="line" />
                <span>{t(lang, "exam.result.sign_mohtamim")}</span>
              </div>
              <div className="result-sign">
                {receiptInfo.stampUrl ? (
                  <img
                    className="stamp-img"
                    src={receiptInfo.stampUrl}
                    alt=""
                  />
                ) : null}
                <div className="line" />
                <span>{t(lang, "exam.result.sign_issued")}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="form-actions no-print">
          <ResultCardImageButton data={imageData} lang={lang} />
          <PrintButton lang={lang} />
        </div>
      </div>
    </div>
  );
}
