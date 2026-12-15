/**
 * امتحان کی ڈیٹ شیٹ (14-12-2026)
 * ہر مضمون کی تاریخ و وقت لکھیں، دن خود آتا ہے — خوبصورت شیٹ،
 * پرنٹ اور WhatsApp کے ساتھ۔
 */
import BackButton from "@/components/BackButton";
import PrintButton from "@/components/PrintButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyMadrasa, getMyMadrasaAddress } from "@/lib/students";
import type { Exam } from "@/lib/exams";
import { saveDateSheet } from "@/app/departments/exams/actions";
import DateSheetForm from "@/app/departments/exams/[id]/datesheet/DateSheetForm";
import { getMyLanguage } from "@/lib/language";
import { whatsappShareLink } from "@/lib/whatsapp";
import { t } from "@/i18n/dictionary";
import { urduWeekday } from "@/lib/urduFormat";

function dayName(date: string): string {
  return urduWeekday(new Date(date + "T00:00:00"));
}
function formatDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${d}-${m}-${y}`;
}

export default async function DateSheetPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const lang = await getMyLanguage();

  const { data, error } = await supabase
    .from("exams")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !data) notFound();
  const exam = data as Exam;

  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has(exam.section)) notFound();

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
  const madrasaAddress = await getMyMadrasaAddress(supabase);

  const sheet = [...(exam.date_sheet ?? [])].sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  const message = [
    `السلام علیکم ورحمة الله وبركاته!`,
    `${madrasaName} — ${exam.name} کی ڈیٹ شیٹ${exam.class_name ? ` (جماعت: ${exam.class_name})` : ""}:`,
    ``,
    ...sheet.map(
      (row) =>
        `${formatDate(row.date)} ${dayName(row.date)} — ${row.subject}${row.time ? ` — ${row.time}` : ""}`,
    ),
  ].join("\n");

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href={`/departments/exams/${exam.id}`} />
          <h2>
            {t(lang, "exam.datesheet")} — {exam.name}
          </h2>
        </div>

        <div className="receipt-head">
          <strong>{madrasaName}</strong>
          {madrasaAddress ? (
            <div className="receipt-sub">{madrasaAddress}</div>
          ) : null}
          <div className="receipt-title">
            {t(lang, "exam.datesheet")} — {exam.name}
            {exam.class_name ? ` — ${exam.class_name}` : ""}
          </div>
          <div className="receipt-wave" />
        </div>

        {sheet.length === 0 ? (
          <p className="empty-state">{t(lang, "exam.datesheet.empty")}</p>
        ) : (
          <>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t(lang, "col.date")}</th>
                    <th>{t(lang, "exam.datesheet.day")}</th>
                    <th>{t(lang, "exam.datesheet.subject")}</th>
                    <th>{t(lang, "exam.datesheet.time")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.map((row) => (
                    <tr key={`${row.subject}-${row.date}`}>
                      <td>{formatDate(row.date)}</td>
                      <td>{dayName(row.date)}</td>
                      <td>
                        <strong>{row.subject}</strong>
                      </td>
                      <td dir="ltr">{row.time || "—"}</td>
                    </tr>
                  ))}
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

        <DateSheetForm
          examId={exam.id}
          subjects={exam.subjects}
          existing={exam.date_sheet ?? []}
          action={saveDateSheet}
          lang={lang}
        />
      </div>
    </div>
  );
}
