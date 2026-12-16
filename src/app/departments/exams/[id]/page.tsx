/**
 * مرحلہ 10 — امتحان کی تفصیل: نمبر درج کرنا + نتائج (خودکار حساب)
 * RLS یقین دلاتی ہے کہ صرف اپنے مدرسے کا امتحان کھل سکتا ہے۔
 * طالبات اسی شعبے کی فعال طالبات ہیں (جماعت لکھی ہو تو وہی جماعت)۔
 */
import BackButton from "@/components/BackButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyLanguage } from "@/lib/language";
import { getMyMadrasaAddress, type Student } from "@/lib/students";
import {
  examTypeLabelLang,
  examTypeSectionLabelLang,
  gradeKey,
  t,
} from "@/i18n/dictionary";
import {
  examAverages,
  incompleteMarks,
  summarizeExamResults,
  type Exam,
  type ExamResult,
} from "@/lib/exams";
import MarksForm from "@/app/departments/exams/MarksForm";
import {
  examAverageMessage,
  whatsappShareLink,
} from "@/lib/whatsapp";
import PrintButton from "@/components/PrintButton";
import { saveMarks } from "@/app/departments/exams/actions";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function ExamDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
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
  // رفتار: نام، پتہ، شعبے کی اجازت اور زبان ایک ساتھ
  const [lang, { data: madrasaData }, madrasaAddress, allowedSections] =
    await Promise.all([
      langP,
      // مرحلہ 61 — پرنٹ والی شیٹ کے سرنامے کے لیے مدرسے کا نام
      supabase
        .from("madrasas")
        .select("name")
        .eq("id", exam.madrasa_id)
        .single(),
      getMyMadrasaAddress(supabase),
      // مرحلہ 54 — بند شعبے کا امتحان نہیں کھلے گا (پرانا امتحان ہو تو
      // شعبہ خالی ہو سکتا ہے — اس صورت میں یہ جانچ نہیں لگتی)
      getMyAllowedSections(supabase),
    ]);
  const madrasaName =
    (madrasaData as { name: string } | null)?.name ??
    t(lang, "app.name");
  if (exam.section && !allowedSections.has(exam.section)) notFound();
  const subjects = exam.subjects ?? [];
  const totalPossible = subjects.length * 100;

  // اس امتحان کی طالبات
  // سارے طلبہ اور سارے نمبر حصوں میں — پوزیشن/اوسط 1000 پر نہ رکیں
  // رفتار: طلبہ اور نمبر ایک ساتھ؛ نمبروں کے صرف تین کالم
  const studentsPromise = fetchAllRows(() => {
    let studentQuery = supabase
      .from("students")
      .select("id, name, father_name, registration_number, class_name")
      .eq("madrasa_id", exam.madrasa_id)
      .eq("department", exam.department)
      .eq("status", "active")
      .order("registration_number", { ascending: true });
    if (exam.section) {
      studentQuery = studentQuery.eq("section", exam.section);
    }
    if (exam.class_name) {
      studentQuery = studentQuery.eq("class_name", exam.class_name);
    }
    return studentQuery;
  });
  // درج شدہ نمبر
  const [{ data: studentData }, { data: resultData }] = await Promise.all([
    studentsPromise,
    fetchAllRows(() =>
      supabase
        .from("exam_results")
        .select("student_id, subject, marks_obtained")
        .eq("madrasa_id", exam.madrasa_id)
        .eq("exam_id", exam.id),
    ),
  ]);
  const students = (studentData ?? []) as Pick<
    Student,
    "id" | "name" | "father_name" | "registration_number" | "class_name"
  >[];
  const results = (resultData ?? []) as ExamResult[];

  // خانوں میں پہلے سے درج نمبر بھرنے کے لیے
  const existing: Record<string, Record<number, number>> = {};
  for (const r of results) {
    const idx = subjects.indexOf(r.subject);
    if (idx < 0) continue;
    if (!existing[r.student_id]) existing[r.student_id] = {};
    existing[r.student_id][idx] = r.marks_obtained;
  }

  // نامکمل نمبر (15-12-2026) — کس طالب علم کے کون سے مضامین رہ گئے
  const incomplete = incompleteMarks(
    students.map((s) => s.id),
    subjects,
    results,
  );
  const studentById = new Map(students.map((s) => [s.id, s]));

  const summaries = summarizeExamResults(
    students.map((s) => s.id),
    results,
    totalPossible,
  );
  // مضمون وار اوسط (15-12-2026) — نمبر درج ہوں تبھی خانہ آئے گا
  const averages = examAverages(
    students.map((s) => s.id),
    subjects,
    results,
  );

  const rankedStudents = students
    .filter((s) => summaries.has(s.id))
    .sort(
      (a, b) =>
        (summaries.get(a.id)?.position ?? 999) -
        (summaries.get(b.id)?.position ?? 999),
    );

  // مرحلہ 61 — درجہ وار: امتحان کسی ایک جماعت کا ہو تو وہی جماعت؛
  // پورے شعبے کا ہو تو ہر جماعت الگ حصے میں (پرنٹ کے لیے)
  const groupedResults =
    exam.class_name
      ? [{ className: exam.class_name, students: rankedStudents }]
      : [
          ...new Set(
            rankedStudents.map((s) => s.class_name || "دیگر"),
          ),
        ].map((className) => ({
          className,
          students: rankedStudents.filter(
            (s) => (s.class_name || "دیگر") === className,
          ),
        }));

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/exams" />
          <h2>{exam.name}</h2>
          <span className="page-count">
            {t(lang, "dept." + exam.department)}
            {exam.exam_type
              ? ` — ${examTypeLabelLang(lang, exam.exam_type)}`
              : ""}
            {exam.section ? ` — ${t(lang, "section." + exam.section)}` : ""}
            {exam.class_name ? ` — ${exam.class_name}` : ""}
          </span>
          <span className="spacer" />
          <span className="no-print">
            <Link
              className="btn-ghost"
              href={`/departments/exams/${exam.id}/merit`}
            >
              {t(lang, "exam.merit")}
            </Link>
          </span>
          <span className="no-print">
            <Link
              className="btn-ghost"
              href={`/departments/exams/${exam.id}/datesheet`}
            >
              {t(lang, "exam.datesheet")}
            </Link>
          </span>
          <span className="no-print">
            <Link
              className="btn-primary"
              href={`/departments/exams/${exam.id}/edit`}
            >
              {t(lang, "exam.detail.edit")}
            </Link>
          </span>
          <span className="no-print">
            <PrintButton lang={lang} />
          </span>
        </div>

        {/* پرنٹ والا ڈبہ — صرف ضروری معلومات (مدرسے کا نام، قسم، جماعت، تاریخ) */}
        <div className="print-only print-box">
          <h2>{madrasaName}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {[
              exam.exam_type
                ? examTypeLabelLang(lang, exam.exam_type)
                : null,
              exam.class_name ??
                [
                  ...new Set(
                    groupedResults
                      .map((g) => g.className)
                      .filter((c) => c !== "دیگر"),
                  ),
                ].join("، "),
              t(lang, "exam.detail.print_date", {
                date: formatDate(exam.exam_date),
              }),
            ]
              .filter((x): x is string => !!x)
              .join(" — ")}
          </p>
        </div>

        <div className="detail-rows no-print">
          <div className="row">
            <span>{t(lang, "exam.form.date")}</span>
            <span>{formatDate(exam.exam_date)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "exam.form.type")}</span>
            <span>
              {examTypeSectionLabelLang(
                lang,
                exam.exam_type,
                exam.section ? t(lang, "section." + exam.section) : "—",
              )}
            </span>
          </div>
          <div className="row">
            <span>{t(lang, "exam.form.subjects")}</span>
            <span>{subjects.join("، ") || "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "exam.detail.total")}</span>
            <span>{urduNumber(totalPossible)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "exam.detail.entered")}</span>
            <span>
              {t(lang, "exam.detail.entered_students", {
                n: urduNumber(summaries.size),
              })}
            </span>
          </div>
        </div>

        {/* نامکمل نمبر والا خانہ (15-12-2026) — پرنٹ میں نہیں */}
        {students.length > 0 && subjects.length > 0 ? (
          incomplete.length === 0 ? (
            <p className="att-success no-print">
              {t(lang, "exam.incomplete.complete")}
            </p>
          ) : (
            <div className="attention-box no-print" style={{ marginInline: 0 }}>
              <span className="attention-title">
                {t(lang, "exam.incomplete.title")} —{" "}
                {t(lang, "exam.incomplete.summary", {
                  n: urduNumber(incomplete.length),
                })}
              </span>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t(lang, "col.reg")}</th>
                      <th>{t(lang, "col.name")}</th>
                      <th>{t(lang, "exam.incomplete.missing_subjects")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {incomplete.map((row) => {
                      const s = studentById.get(row.studentId);
                      if (!s) return null;
                      return (
                        <tr key={row.studentId}>
                          <td>{s.registration_number}</td>
                          <td>
                            {s.name}
                            <br />
                            <span className="sub">{s.father_name}</span>
                          </td>
                          <td>{row.missingSubjects.join("، ")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : null}

        {/* مضمون وار اوسط والا خانہ (15-12-2026) — پرنٹ میں نہیں */}
        {averages ? (
          <div className="attention-box no-print" style={{ marginInline: 0 }}>
            <span className="attention-title">
              {t(lang, "exam.average.title")}
            </span>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "exam.average.overall")}</span>
                <span>{averages.overallPercentage.toFixed(1)}٪</span>
              </div>
              <div className="row">
                <span>{t(lang, "exam.average.pass_rate")}</span>
                <span>
                  {averages.passRate.toFixed(1)}٪ —{" "}
                  {t(lang, "exam.average.pass_detail", {
                    pass: urduNumber(averages.passCount),
                    total: urduNumber(averages.countedStudents),
                  })}
                </span>
              </div>
            </div>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t(lang, "exam.average.subject")}</th>
                    <th>{t(lang, "exam.average.average")}</th>
                  </tr>
                </thead>
                <tbody>
                  {averages.subjects.map((s) => (
                    <tr key={s.subject}>
                      <td>
                        {s.subject}
                        {s.subject === averages.weakestSubject &&
                        averages.subjects.length > 1 ? (
                          <>
                            {" "}
                            <span className="badge badge-withdrawn">
                              {t(lang, "exam.average.weakest")}
                            </span>
                          </>
                        ) : null}
                      </td>
                      <td
                        style={
                          s.subject === averages.weakestSubject &&
                          averages.subjects.length > 1
                            ? { color: "#8a1f16", fontWeight: 700 }
                            : undefined
                        }
                      >
                        {s.averagePercentage.toFixed(1)}٪
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="form-actions">
              <a
                className="btn-whatsapp"
                href={whatsappShareLink(
                  examAverageMessage({
                    madrasaName,
                    examName: exam.name,
                    className: exam.class_name,
                    overallPercentage: averages.overallPercentage,
                    passCount: averages.passCount,
                    countedStudents: averages.countedStudents,
                    passRate: averages.passRate,
                    subjects: averages.subjects,
                  }),
                )}
                target="_blank"
                rel="noreferrer"
              >
                {t(lang, "schedule.whatsapp_send")}
              </a>
            </div>
          </div>
        ) : null}

        {/* مرحلہ 61 — نمبر درج کرنے والا فارم پرنٹ میں نہیں دکھتا */}
        <div className="no-print">
          {students.length === 0 ? (
            <p className="empty-state">
              {t(lang, "exam.detail.no_students")}
            </p>
          ) : (
            <>
              <h3 className="form-section-title">
                {t(lang, "exam.detail.marks_title")}
              </h3>
              <MarksForm
                examId={exam.id}
                students={students}
                subjects={subjects}
                existing={existing}
                action={saveMarks}
                lang={lang}
              />
            </>
          )}
        </div>

        {rankedStudents.length > 0 ? (
          <>
            <h3 className="form-section-title">
              {t(lang, "exam.detail.results")}
            </h3>
            {groupedResults.map((group) => (
              <div key={group.className}>
                {groupedResults.length > 1 ? (
                  <h4 className="form-section-title">
                    {group.className === "دیگر"
                      ? t(lang, "exam.detail.other_class")
                      : group.className}
                  </h4>
                ) : null}
                <div className="tbl-wrap">
                  <table className="tbl exam-print">
                    <thead>
                      <tr>
                        <th>{t(lang, "exam.col.position")}</th>
                        <th>{t(lang, "col.name")}</th>
                        {subjects.map((s) => (
                          <th key={s}>{s}</th>
                        ))}
                        <th>{t(lang, "exam.col.total")}</th>
                        <th>{t(lang, "exam.col.percentage")}</th>
                        <th>{t(lang, "exam.col.grade")}</th>
                        <th className="no-print">
                          {t(lang, "exam.col.result")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.students.map((s) => {
                        const sum = summaries.get(s.id);
                        if (!sum) return null;
                        return (
                          <tr key={s.id}>
                            <td>
                              {sum.position ? urduNumber(sum.position) : "—"}
                            </td>
                            <td>
                              {s.name}
                              <br />
                              <span className="sub">{s.father_name}</span>
                            </td>
                            {subjects.map((_, idx) => {
                              const m = existing[s.id]?.[idx];
                              return (
                                <td key={idx}>
                                  {m === undefined
                                    ? "—"
                                    : urduNumber(m)}
                                </td>
                              );
                            })}
                            <td>
                              {urduNumber(sum.totalObtained)}
                              /{" "}
                              {urduNumber(sum.totalPossible)}
                            </td>
                            <td>{sum.percentage.toFixed(1)}%</td>
                            <td>{t(lang, gradeKey(sum.grade))}</td>
                            <td className="no-print">
                              <Link
                                href={`/departments/exams/${exam.id}/result/${s.id}`}
                              >
                                {t(lang, "common.view")}
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </>
        ) : null}
      </div>
    </div>
  );
}
