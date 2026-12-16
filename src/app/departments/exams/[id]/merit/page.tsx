/**
 * امتحان کی پوزیشن فہرست (14-12-2026)
 * اول، دوم، سوم نمایاں خانوں میں، باقی طلبہ ترتیب سے —
 * پرنٹ اور WhatsApp کے ساتھ۔
 */
import BackButton from "@/components/BackButton";
import PrintButton from "@/components/PrintButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyMadrasa, getMyMadrasaAddress, type Student } from "@/lib/students";
import { summarizeExamResults, type Exam, type ExamResult } from "@/lib/exams";
import {
  parseExamTotals,
  summariesFromTotals,
} from "@/lib/listTotals";
import { getMyLanguage } from "@/lib/language";
import { whatsappShareLink } from "@/lib/whatsapp";
import { t } from "@/i18n/dictionary";

export default async function MeritPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const lang = await getMyLanguage();

  const { data, error } = await supabase
    .from("exams")
    .select("id, madrasa_id, name, exam_date, department, section, exam_type, class_name, subjects")
    .eq("id", id)
    .single();
  if (error || !data) notFound();
  const exam = data as unknown as Exam;

  // رفتار: شعبے کی اجازت، مدرسہ اور پتہ ایک ساتھ
  const [allowedSections, mine, madrasaAddress] = await Promise.all([
    getMyAllowedSections(supabase),
    getMyMadrasa(supabase),
    getMyMadrasaAddress(supabase),
  ]);
  if (exam.section && !allowedSections.has(exam.section)) notFound();

  let madrasaName = t(lang, "app.name");
  if (mine) {
    const { data: madrasa } = await supabase
      .from("madrasas")
      .select("name")
      .eq("id", mine.madrasaId)
      .single();
    if (madrasa?.name) madrasaName = madrasa.name as string;
  }

  const totalPossible = (exam.subjects ?? []).length * 100;

  // رفتار (086): کل نمبر فی طالب علم ایک سوال میں — مضمون وار ساری
  // قطاریں نہیں آتیں۔ نہ چلے تو نیچے پرانا رستہ چلے گا۔
  const totalsRpc = await supabase.rpc("get_exam_totals", {
    p_exam_id: exam.id,
  });
  const totalRows = totalsRpc.error
    ? null
    : parseExamTotals(totalsRpc.data);

  let students: Pick<
    Student,
    "id" | "name" | "father_name" | "registration_number" | "class_name"
  >[];
  let summaries: ReturnType<typeof summarizeExamResults>;
  if (totalRows) {
    students = totalRows;
    summaries = summariesFromTotals(totalRows, totalPossible);
  } else {
  // سارے طلبہ اور سارے نمبر حصوں میں — پوزیشن/اوسط 1000 پر نہ رکیں
  const { data: studentData } = await fetchAllRows(() => {
    let studentQuery = supabase
      .from("students")
      .select("id, name, father_name, registration_number, class_name")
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
  students = (studentData ?? []) as Pick<
    Student,
    "id" | "name" | "father_name" | "registration_number" | "class_name"
  >[];

  const { data: resultData } = await fetchAllRows(() =>
    supabase
      .from("exam_results")
      .select("student_id, subject, marks_obtained")
      .eq("madrasa_id", exam.madrasa_id)
      .eq("exam_id", exam.id),
  );
  const results = (resultData ?? []) as ExamResult[];

  summaries = summarizeExamResults(
    students.map((s) => s.id),
    results,
    totalPossible,
  );
  }
  const ranked = students
    .filter((s) => summaries.has(s.id))
    .sort(
      (a, b) =>
        (summaries.get(a.id)?.position ?? 999) -
        (summaries.get(b.id)?.position ?? 999),
    );

  const topLabels = [
    t(lang, "exam.merit.first"),
    t(lang, "exam.merit.second"),
    t(lang, "exam.merit.third"),
  ];

  const message = [
    `السلام علیکم ورحمة الله وبركاته!`,
    `${madrasaName} — ${exam.name} کی پوزیشن فہرست${exam.class_name ? ` (جماعت: ${exam.class_name})` : ""}:`,
    ``,
    ...ranked.map((s) => {
      const sum = summaries.get(s.id)!;
      return `${sum.position}۔ ${s.name} — ${sum.totalObtained}/${totalPossible} — ${sum.percentage.toFixed(1)}٪ — ${sum.grade}`;
    }),
  ].join("\n");

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href={`/departments/exams/${exam.id}`} />
          <h2>
            {t(lang, "exam.merit")} — {exam.name}
          </h2>
        </div>

        <div className="receipt-head">
          <strong>{madrasaName}</strong>
          {madrasaAddress ? (
            <div className="receipt-sub">{madrasaAddress}</div>
          ) : null}
          <div className="receipt-title">
            {t(lang, "exam.merit")} — {exam.name}
            {exam.class_name ? ` — ${exam.class_name}` : ""}
          </div>
          <div className="receipt-wave" />
        </div>

        {ranked.length === 0 ? (
          <p className="empty-state">{t(lang, "exam.merit.empty")}</p>
        ) : (
          <>
            <div className="stat-grid">
              {ranked.slice(0, 3).map((s, i) => {
                const sum = summaries.get(s.id)!;
                return (
                  <div className="stat-card" key={s.id}>
                    <div className="stat-label">{topLabels[i]}</div>
                    <div className="stat-value">{s.name}</div>
                    <div className="stat-sub">
                      {sum.totalObtained}/{totalPossible} —{" "}
                      {sum.percentage.toFixed(1)}٪ — {sum.grade}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t(lang, "exam.merit.position")}</th>
                    <th>{t(lang, "col.name")}</th>
                    <th>{t(lang, "exam.merit.father")}</th>
                    <th>{t(lang, "exam.merit.total")}</th>
                    <th>{t(lang, "exam.merit.percentage")}</th>
                    <th>{t(lang, "exam.merit.grade")}</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((s) => {
                    const sum = summaries.get(s.id)!;
                    return (
                      <tr key={s.id}>
                        <td>
                          <strong>{sum.position}</strong>
                        </td>
                        <td>{s.name}</td>
                        <td>{s.father_name ?? "—"}</td>
                        <td>
                          {sum.totalObtained}/{totalPossible}
                        </td>
                        <td>{sum.percentage.toFixed(1)}٪</td>
                        <td>{sum.grade}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="form-actions no-print">
              <PrintButton lang={lang} />
              <a
                className="btn-whatsapp"
                href={whatsappShareLink(message)}
                target="_blank"
                rel="noreferrer"
              >
                {t(lang, "schedule.whatsapp_send")}
              </a>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
