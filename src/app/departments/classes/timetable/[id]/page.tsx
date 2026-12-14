/** ٹائم ٹیبل دیکھنا + بدلنا (14-12-2026) — پرنٹ اور WhatsApp کے ساتھ */
import BackButton from "@/components/BackButton";
import PrintButton from "@/components/PrintButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyMadrasaName, getMyMadrasaAddress } from "@/lib/students";
import { getMyLanguage } from "@/lib/language";
import { whatsappShareLink } from "@/lib/whatsapp";
import { t } from "@/i18n/dictionary";
import type { Timetable } from "@/lib/timetable";
import {
  saveTimetable,
  deleteTimetable,
} from "@/app/departments/classes/timetable/actions";
import TimetableEditor from "@/app/departments/classes/timetable/[id]/TimetableEditor";

export default async function TimetablePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const lang = await getMyLanguage();

  const { data, error } = await supabase
    .from("timetables")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !data) notFound();
  const tt = data as Timetable;

  const madrasaName = (await getMyMadrasaName(supabase)) ?? t(lang, "app.name");
  const madrasaAddress = await getMyMadrasaAddress(supabase);

  const { data: teacherData } = await supabase
    .from("teachers")
    .select("name")
    .eq("status", "active")
    .order("name", { ascending: true });
  const teachers = ((teacherData ?? []) as { name: string }[]).map((x) => x.name);

  const message = [
    `السلام علیکم ورحمة الله وبركاته!`,
    `${madrasaName} — ٹائم ٹیبل (${tt.name}):`,
    ``,
    ...tt.data.periods.map((p) =>
      p.isBreak
        ? `وقفہ: ${p.from} تا ${p.to}`
        : `${p.label} گھنٹہ (${p.from} تا ${p.to}): ` +
          tt.data.classes
            .map((c, ci) => {
              const cell = tt.data.cells[`${tt.data.periods.indexOf(p)}_${ci}`];
              return cell && (cell.teacher || cell.book)
                ? `${c}: ${cell.book}${cell.teacher ? ` (${cell.teacher})` : ""}`
                : null;
            })
            .filter(Boolean)
            .join("، "),
    ),
  ].join("\n");

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/classes/timetable" />
          <h2>
            {t(lang, "timetable.title")} — {tt.name}
          </h2>
          <span className="spacer" />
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

        <div className="receipt-head">
          <strong>{madrasaName}</strong>
          {madrasaAddress ? (
            <div className="receipt-sub">{madrasaAddress}</div>
          ) : null}
          <div className="receipt-title">
            {t(lang, "timetable.title")} — {tt.name}
          </div>
          <div className="receipt-wave" />
        </div>

        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t(lang, "timetable.period")}</th>
                {tt.data.classes.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tt.data.periods.map((p, pi) => (
                <tr key={pi}>
                  <td>
                    <strong>{p.label}</strong>
                    <div dir="ltr">
                      {p.from} – {p.to}
                    </div>
                  </td>
                  {p.isBreak ? (
                    <td colSpan={Math.max(tt.data.classes.length, 1)}>
                      <strong>{t(lang, "timetable.break")}</strong>
                    </td>
                  ) : (
                    tt.data.classes.map((_, ci) => {
                      const cell = tt.data.cells[`${pi}_${ci}`];
                      return (
                        <td key={ci}>
                          {cell && (cell.book || cell.teacher) ? (
                            <>
                              <strong>{cell.book}</strong>
                              {cell.teacher ? <div>{cell.teacher}</div> : null}
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <TimetableEditor
          id={tt.id}
          initialName={tt.name}
          initialData={tt.data}
          teachers={teachers}
          saveAction={saveTimetable}
          deleteAction={deleteTimetable}
          lang={lang}
        />
      </div>
    </div>
  );
}
