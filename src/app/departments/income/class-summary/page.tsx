/**
 * جماعت وار فیس وصولی کا خلاصہ (15-12-2026)
 * مہینہ چنیں تو ہر جماعت کی متوقع فیس (رعایت کے بعد)، وصول شدہ
 * اور باقی رقم — پرنٹ اور WhatsApp پر بھیجنے کے ساتھ۔
 */
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import PrintButton from "@/components/PrintButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  getMyMadrasa,
  getMyMadrasaName,
  getMyMadrasaAddress,
  DEPARTMENT_LABELS,
  SECTION_LABELS,
  type DepartmentId,
  type SectionId,
} from "@/lib/students";
import { feeForStudent, type FeeScheduleEntry } from "@/lib/feeSchedule";
import { summarizeClassFees } from "@/lib/classFeeSummary";
import { currentMonthInKarachi, formatMonthUrdu } from "@/lib/fees";
import { getMyLanguage } from "@/lib/language";
import { whatsappShareLink } from "@/lib/whatsapp";
import { t } from "@/i18n/dictionary";
import { urduNumber } from "@/lib/urduFormat";
import {
  finishClassFeeSummary,
  parseClassFeeSummary,
} from "@/lib/listTotals";

interface SummaryStudent {
  id: string;
  class_name: string | null;
  section: string;
  department: string;
  fee_discount?: number | null;
}

export default async function ClassFeeSummaryPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const supabase = await createClient();
  const lang = await getMyLanguage();
  const params = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(params.month ?? "")
    ? params.month!
    : currentMonthInKarachi();

  const [mine, allowedSections, madrasaNameRaw, madrasaAddress] =
    await Promise.all([
      getMyMadrasa(supabase),
      getMyAllowedSections(supabase),
      getMyMadrasaName(supabase),
      getMyMadrasaAddress(supabase),
    ]);
  const madrasaName = madrasaNameRaw ?? t(lang, "app.name");

  // رفتار (086): جماعت وار خلاصہ ایک سوال میں — سارے طلبہ/ادائیگیاں
  // نہیں آتیں۔ نہ چلے تو نیچے پرانا رستہ چلے گا۔
  const summaryRpc = mine
    ? await supabase.rpc("get_class_fee_summary", { p_month: month })
    : null;
  const summaryRows = summaryRpc && !summaryRpc.error
    ? parseClassFeeSummary(summaryRpc.data)
    : null;
  let rows: ReturnType<typeof summarizeClassFees>["rows"];
  let totals: ReturnType<typeof summarizeClassFees>["totals"];
  if (summaryRows) {
    ({ rows, totals } = finishClassFeeSummary(summaryRows));
  } else {

  const buildStudentsQuery = (columns: string) =>
    supabase
      .from("students")
      .select(columns)
      .eq("madrasa_id", mine!.madrasaId)
      .eq("status", "active");
  let studentData: unknown[] = [];
  if (mine) {
    let res = await fetchAllRows(() =>
      buildStudentsQuery("id, class_name, section, department, fee_discount"),
    );
    if (res.error) {
      res = await fetchAllRows(() =>
        buildStudentsQuery("id, class_name, section, department"),
      );
    }
    studentData = res.data ?? [];
  }
  const students = ((studentData ?? []) as unknown as SummaryStudent[]).filter(
    (s) => allowedSections.has((s.section ?? "banat") as SectionId),
  );

  const [{ data: scheduleData }, { data: paidData }] = await Promise.all([
    fetchAllRows(() =>
      supabase
        .from("fee_schedule")
        .select("department, class_name, amount")
        .eq("status", "active"),
    ),
    mine
      ? fetchAllRows(() =>
          supabase
            .from("fee_payments")
            .select("student_id, amount")
            .eq("madrasa_id", mine.madrasaId)
            .eq("fee_month", month)
            .eq("status", "active"),
        )
      : Promise.resolve({ data: [] }),
  ]);
  const scheduleEntries = (scheduleData ?? []) as FeeScheduleEntry[];
  const collectedByStudent = new Map<string, number>();
  for (const p of (paidData ?? []) as { student_id: string; amount: number }[]) {
    collectedByStudent.set(
      p.student_id,
      (collectedByStudent.get(p.student_id) ?? 0) + Number(p.amount ?? 0),
    );
  }

  ({ rows, totals } = summarizeClassFees(
    students.map((s) => ({
      id: s.id,
      department: s.department,
      class_name: s.class_name,
      section: s.section ?? "banat",
      expected: feeForStudent(
        scheduleEntries,
        s.department as DepartmentId,
        s.class_name,
        s.fee_discount,
      ),
    })),
    collectedByStudent,
  ));
  }

  const money = (n: number) =>
    t(lang, "common.money", { n: urduNumber(n) });
  const num = (n: number) => urduNumber(n);
  const classLabel = (department: string, className: string, section: string) =>
    `${DEPARTMENT_LABELS[department as DepartmentId] ?? department}${
      className ? ` — ${className}` : ""
    } (${SECTION_LABELS[section as SectionId] ?? section})`;

  const shareMessage = [
    `${madrasaName} — ${t(lang, "fee.class_summary")}`,
    `${t(lang, "fee.challan.month")}: ${formatMonthUrdu(month)}`,
    ...rows.map(
      (r) =>
        `${classLabel(r.department, r.className, r.section)}: ${t(lang, "fee.class_summary.expected")} ${money(r.expected)}، ${t(lang, "fee.class_summary.collected")} ${money(r.collected)}، ${t(lang, "fee.class_summary.remaining")} ${money(r.remaining)}`,
    ),
    `${t(lang, "fee.class_summary.total")}: ${t(lang, "fee.class_summary.expected")} ${money(totals.expected)}، ${t(lang, "fee.class_summary.collected")} ${money(totals.collected)}، ${t(lang, "fee.class_summary.remaining")} ${money(totals.remaining)}`,
  ].join("\n");

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/income" />
          <h2>{t(lang, "fee.class_summary")}</h2>
          <span className="spacer" />
          <a
            className="btn-whatsapp"
            href={whatsappShareLink(shareMessage)}
            target="_blank"
            rel="noreferrer"
          >
            {t(lang, "schedule.whatsapp_send")}
          </a>
          <PrintButton lang={lang} />
        </div>

        <div className="print-only print-sheet-head">
          <h2>{madrasaName}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {t(lang, "fee.class_summary")} — {formatMonthUrdu(month)}
          </p>
        </div>

        <AutoFilterForm className="filter-row no-print">
          <label className="field">
            <span className="field-label">{t(lang, "fee.challan.month")}</span>
            <input
              className="field-input"
              type="month"
              name="month"
              defaultValue={month}
            />
          </label>
        </AutoFilterForm>

        {rows.length === 0 ? (
          <p className="empty-state">{t(lang, "fee.challan.empty")}</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "col.class")}</th>
                  <th>{t(lang, "fee.class_summary.students")}</th>
                  <th>{t(lang, "fee.class_summary.expected")}</th>
                  <th>{t(lang, "fee.class_summary.collected")}</th>
                  <th>{t(lang, "fee.class_summary.remaining")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td>
                      <strong>
                        {classLabel(r.department, r.className, r.section)}
                      </strong>
                    </td>
                    <td>{num(r.students)}</td>
                    <td>{money(r.expected)}</td>
                    <td>{money(r.collected)}</td>
                    <td>
                      <strong>{money(r.remaining)}</strong>
                    </td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <strong>{t(lang, "fee.class_summary.total")}</strong>
                  </td>
                  <td>
                    <strong>{num(totals.students)}</strong>
                  </td>
                  <td>
                    <strong>{money(totals.expected)}</strong>
                  </td>
                  <td>
                    <strong>{money(totals.collected)}</strong>
                  </td>
                  <td>
                    <strong>{money(totals.remaining)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
