/**
 * مرحلہ 15 — ایک طالبہ کا مکمل تعلیمی ریکارڈ (سرور صفحہ، صرف دیکھنے کے لیے)
 * کوئی نئی میز نہیں — ریکارڈ پہلے سے موجود میزوں سے بنتا ہے:
 * طلبہ (ذاتی تفصیل)، حاضری (خلاصہ)، امتحانات اور نتائج (کارکردگی)، داخلے۔
 * جس چیز کا ریکارڈ ابھی نہیں ہے وہاں "ابھی درج نہیں ہے" لکھا ہوتا ہے۔
 * RLS یقین دلاتی ہے کہ صرف اپنے مدرسے کا ریکارڈ کھل سکتا ہے۔
 * مرحلہ 38 — حفظ شعبے کی طالبات کے لیے "حفظ کی پیش رفت" کا حصہ بھی ہے
 * (سبق / سبقی / منزل)۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyAllowedSections } from "@/lib/permissions";
import type { Student } from "@/lib/students";
import type {
  AttendanceRecord,
  AttendanceStatus,
} from "@/lib/attendance";
import {
  summarizeExamResults,
  type Exam,
  type ExamResult,
} from "@/lib/exams";
import type { HifzProgress } from "@/lib/hifz";
import { getMyLanguage } from "@/lib/language";
import { studentStatusLabel, t } from "@/i18n/dictionary";
import HifzProgressForm, {
  type HifzTeacher,
} from "@/app/departments/academic/HifzProgressForm";
import VoidHifzButton from "@/app/departments/academic/VoidHifzButton";
import {
  examResultMessage,
  getMadrasaNameForMessage,
  messagePhone,
  whatsappLink,
} from "@/lib/whatsapp";
import { urduDateFromDate, urduDecimal, urduNumber } from "@/lib/urduFormat";
import {
  gradeForPct,
  parseStudentAcademic,
} from "@/lib/listTotals";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function AcademicRecordPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const langP = getMyLanguage();

  const { data: studentData, error: studentError } = await supabase
    .from("students")
    .select(
      "id, name, father_name, registration_number, department, section, class_name, admission_date, guardian_name, guardian_phone, whatsapp_number, status",
    )
    .eq("id", id)
    .single();
  if (studentError || !studentData) {
    notFound();
  }
  const student = studentData as unknown as Student;
  // مرحلہ 54 — بند شعبے کا ریکارڈ نہیں کھلے گا
  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has(student.section)) notFound();

  // ساری معلومات ایک ساتھ — صفحہ تیز کھلے (14-12-2026)
  // رفتار (086): حاضری گنتی + امتحان وار نتیجہ/پوزیشن ایک سوال میں —
  // سارے طلبہ اور سارے نتائج نہیں آتے۔ نہ چلے تو پرانا رستہ نیچے ہے۔
  const isHifz = student.department === "hifz";
  const [
    academicRpc,
    madrasaName,
    admissionRes,
    hifzRes,
    hifzTeachersRes,
  ] = await Promise.all([
    supabase.rpc("get_student_academic", { p_student_id: id }),
    getMadrasaNameForMessage(supabase),
    supabase
      .from("admissions")
      .select("admission_date, previous_madrasa, status")
      .eq("student_id", id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    isHifz
      ? supabase
          .from("hifz_progress")
          .select("*, teachers(name, father_name)")
          .eq("student_id", id)
          .order("progress_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(20)
      : Promise.resolve({ data: null, error: null }),
    isHifz
      ? supabase
          .from("teachers")
          .select("id, name, father_name, position")
          .eq("status", "active")
          .order("name", { ascending: true })
      : Promise.resolve({ data: null, error: null }),
  ]);

  const academic = academicRpc.error
    ? null
    : parseStudentAcademic(academicRpc.data);

  let attCount: Record<AttendanceStatus, number>;
  let attTotal: number;
  let examRows: {
    exam: Pick<Exam, "id" | "name" | "exam_date" | "exam_type">;
    mine:
      | {
          totalObtained: number;
          totalPossible: number;
          percentage: number;
          grade: string;
          position: number | null;
        }
      | undefined;
  }[];
  if (academic) {
    attCount = {
      present: academic.attendance.present,
      absent: academic.attendance.absent,
      leave: academic.attendance.leave,
      sick: academic.attendance.sick,
    };
    attTotal = academic.attendance.total;
    examRows = academic.exams.map((e) => {
      const totalPossible = e.subjects_count * 100;
      const percentage =
        totalPossible > 0 ? (e.total / totalPossible) * 100 : 0;
      return {
        exam: {
          id: e.id,
          name: e.name,
          exam_date: e.exam_date,
          exam_type: e.exam_type,
        },
        mine: {
          totalObtained: e.total,
          totalPossible,
          percentage,
          grade: gradeForPct(percentage),
          position: e.position,
        },
      };
    });
  } else {
    // پرانا رستہ — SQL 086 نہ چلی ہو تو ساری معلومات حصوں میں
    const [attRes, examsRes, allStudentsRes, resultsRes] =
      await Promise.all([
        fetchAllRows(() =>
          supabase
            .from("student_attendance")
            .select("status")
            .eq("student_id", id),
        ),
        fetchAllRows(() =>
          supabase
            .from("exams")
            .select(
              "id, name, exam_date, department, class_name, subjects, exam_type",
            )
            .order("exam_date", { ascending: false }),
        ),
        fetchAllRows(() => supabase.from("students").select("id")),
        fetchAllRows(() =>
          supabase
            .from("exam_results")
            .select("exam_id, student_id, marks_obtained"),
        ),
      ]);
    const attendance = (attRes.data ?? []) as Pick<
      AttendanceRecord,
      "status"
    >[];
    attCount = { present: 0, absent: 0, leave: 0, sick: 0 };
    for (const a of attendance) {
      attCount[a.status] = (attCount[a.status] ?? 0) + 1;
    }
    attTotal = attendance.length;

    const exams = (examsRes.data ?? []) as Exam[];
    const allStudentIds = (
      (allStudentsRes.data ?? []) as { id: string }[]
    ).map((s) => s.id);
    const allResults = (resultsRes.data ?? []) as ExamResult[];

    examRows = exams
      .map((exam) => {
        const examResults = allResults.filter((r) => r.exam_id === exam.id);
        const summaries = summarizeExamResults(
          allStudentIds,
          examResults,
          exam.subjects.length * 100,
        );
        const mine = summaries.get(student.id);
        return { exam, mine };
      })
      .filter((row) => row.mine);
  }
  const attPercentage =
    attTotal > 0 ? (attCount.present / attTotal) * 100 : null;

  const admission = admissionRes.data as {
    admission_date: string;
    previous_madrasa: string | null;
    status: string;
  } | null;

  const hifzRows = (hifzRes.data ?? []) as HifzProgress[];
  const hifzTableMissing =
    (hifzRes.error as { code?: string } | null)?.code === "42P01";
  const hifzTeachers = (hifzTeachersRes.data ?? []) as HifzTeacher[];

  const lang = await langP;

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/academic" />
          <h2>{student.name}</h2>
          <span
            className={`badge${student.status === "withdrawn" ? " badge-withdrawn" : ""}`}
          >
            {studentStatusLabel(lang, student.status, student.section)}
          </span>
        </div>

        <h3 className="form-section-title">{t(lang, "academic.sec.personal")}</h3>
        <div className="detail-rows">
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
            <span>{t(lang, "col.class")}</span>
            <span>{student.class_name || "—"}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.detail.admission_date")}</span>
            <span>{formatDate(student.admission_date)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "student.detail.guardian")}</span>
            <span>{student.guardian_name || "—"}</span>
          </div>
        </div>

        <h3 className="form-section-title">{t(lang, "academic.sec.attendance")}</h3>
        {attTotal === 0 ? (
          <p className="empty-state">{t(lang, "academic.att.empty")}</p>
        ) : (
          <div className="detail-rows">
            <div className="row">
              <span>{t(lang, "academic.att.total_days")}</span>
              <span>{urduNumber(attTotal)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "att.status.present")}</span>
              <span>{urduNumber(attCount.present)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "att.status.sick")}</span>
              <span>{urduNumber(attCount.sick)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "att.status.absent")}</span>
              <span>{urduNumber(attCount.absent)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "att.status.leave")}</span>
              <span>{urduNumber(attCount.leave)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "academic.att.percentage")}</span>
              <span>
                {attPercentage === null
                  ? "—"
                  : `${urduDecimal(attPercentage, 1)}٪`}
              </span>
            </div>
          </div>
        )}

        <h3 className="form-section-title">{t(lang, "academic.sec.exams")}</h3>
        {examRows.length === 0 ? (
          <p className="empty-state">{t(lang, "academic.exams.empty")}</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "academic.exam.col_exam")}</th>
                  <th>{t(lang, "att.form.date")}</th>
                  <th>{t(lang, "academic.exam.col_total")}</th>
                  <th>{t(lang, "academic.exam.col_percent")}</th>
                  <th>{t(lang, "academic.exam.col_grade")}</th>
                  <th>{t(lang, "academic.exam.col_position")}</th>
                  <th>{t(lang, "academic.exam.col_message")}</th>
                  <th>{t(lang, "academic.exam.col_result")}</th>
                </tr>
              </thead>
              <tbody>
                {examRows.map(({ exam, mine }) => {
                  // مرحلہ 44 — امتحان کے نتیجے کا WhatsApp پیغام
                  const resultLink = mine
                    ? whatsappLink(
                        messagePhone(
                          student.guardian_phone,
                          student.whatsapp_number,
                        ),
                        examResultMessage({
                          madrasaName,
                          studentName: student.name,
                          examName: exam.name,
                          obtained: mine.totalObtained,
                          possible: mine.totalPossible,
                          percentage: mine.percentage,
                          grade: mine.grade,
                        }),
                      )
                    : null;
                  return (
                    <tr key={exam.id}>
                      <td>
                        <Link href={`/departments/exams/${exam.id}`}>
                          {exam.name}
                        </Link>
                        {exam.exam_type
                          ? ` (${t(lang, `exam.type.${exam.exam_type}`)})`
                          : ""}
                      </td>
                      <td>{formatDate(exam.exam_date)}</td>
                      <td>
                        {mine
                          ? `${urduNumber(mine.totalObtained)} / ${urduNumber(mine.totalPossible)}`
                          : "—"}
                      </td>
                      <td>
                        {mine
                          ? `${urduDecimal(mine.percentage, 1)}٪`
                          : "—"}
                      </td>
                      <td>{mine ? mine.grade : "—"}</td>
                      <td>
                        {mine && mine.position !== null
                          ? urduNumber(mine.position)
                          : "—"}
                      </td>
                      <td>
                        {mine ? (
                          resultLink ? (
                            <a
                              className="btn-ghost"
                              href={resultLink}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {t(lang, "academic.exam.send_whatsapp")}
                            </a>
                          ) : (
                            t(lang, "academic.exam.no_phone")
                          )
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {mine ? (
                          <Link
                            href={`/departments/exams/${exam.id}/result/${id}`}
                          >
                            {t(lang, "common.view")}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {student.department === "hifz" ? (
          <>
            <h3 className="form-section-title">{t(lang, "academic.sec.hifz")}</h3>
            {hifzTableMissing ? (
              <p className="empty-state">
                {t(lang, "academic.hifz.table_missing")}
              </p>
            ) : (
              <>
                <HifzProgressForm studentId={student.id} teachers={hifzTeachers} lang={lang} />
                {hifzRows.length === 0 ? (
                  <p className="empty-state">
                    {t(lang, "academic.hifz.empty")}
                  </p>
                ) : (
                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>{t(lang, "att.form.date")}</th>
                          <th>{t(lang, "col.type")}</th>
                          <th>{t(lang, "academic.hifz.col_portion")}</th>
                          <th>{t(lang, "academic.hifz.col_quality")}</th>
                          <th>{t(lang, "academic.hifz.col_listener")}</th>
                          <th>{t(lang, "col.status")}</th>
                          <th>{t(lang, "academic.hifz.col_action")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hifzRows.map((r) => (
                          <tr key={r.id}>
                            <td>{formatDate(r.progress_date)}</td>
                            <td>{t(lang, `hifz.kind.${r.kind}`)}</td>
                            <td>{r.portion}</td>
                            <td>{t(lang, `hifz.quality.${r.quality}`)}</td>
                            <td>
                              {r.teachers
                                ? `${r.teachers.name} — ${r.teachers.father_name}`
                                : "—"}
                            </td>
                            <td>
                              <span
                                className={`badge${r.status === "voided" ? " badge-withdrawn" : ""}`}
                              >
                                {t(lang, `hifz.status.${r.status}`)}
                              </span>
                            </td>
                            <td>
                              {r.status === "active" ? (
                                <VoidHifzButton
                                  id={r.id}
                                  studentId={student.id}
                                  lang={lang}
                                />
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </>
        ) : null}

        <h3 className="form-section-title">{t(lang, "academic.sec.admission")}</h3>
        {admission ? (
          <div className="detail-rows">
            <div className="row">
              <span>{t(lang, "student.detail.admission_date")}</span>
              <span>{formatDate(admission.admission_date)}</span>
            </div>
            <div className="row">
              <span>{t(lang, "admission.detail.prev_madrasa")}</span>
              <span>{admission.previous_madrasa || "—"}</span>
            </div>
          </div>
        ) : (
          <p className="empty-state">
            {t(lang, "academic.admission.empty")}
          </p>
        )}

        <div className="form-actions">
          <Link className="btn-ghost" href={`/departments/students/${student.id}`}>
            {t(lang, "academic.view_student")}
          </Link>
        </div>

      </div>
    </div>
  );
}
