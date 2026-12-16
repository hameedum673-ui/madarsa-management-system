/**
 * فیس چالان (14-12-2026)
 * مہینہ اور جماعت چنیں تو ہر طالب علم کا الگ چالان — پرنٹ،
 * تصویر محفوظ اور سرپرست کو WhatsApp۔ ادا شدہ پر نشان آتا ہے۔
 */
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import PrintButton from "@/components/PrintButton";
import SaveSlipImageButton from "@/components/SaveSlipImageButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  getMyMadrasa,
  getMyMadrasaName,
  getMyMadrasaAddress,
  getMyMadrasaReceiptInfo,
  type DepartmentId,
} from "@/lib/students";
import { feeForStudent, type FeeScheduleEntry } from "@/lib/feeSchedule";
import { currentMonthInKarachi, formatMonthUrdu } from "@/lib/fees";
import { getMyLanguage } from "@/lib/language";
import { messagePhone, whatsappLink } from "@/lib/whatsapp";
import { t } from "@/i18n/dictionary";
import { urduNumber } from "@/lib/urduFormat";
import { parsePaidByStudent } from "@/lib/listTotals";

interface ChallanStudent {
  id: string;
  name: string;
  father_name: string | null;
  registration_number: string | null;
  class_name: string | null;
  section: string;
  department: string;
  guardian_phone: string | null;
  whatsapp_number: string | null;
  fee_discount?: number | null;
}

export default async function FeeChallanPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; class?: string }>;
}) {
  const supabase = await createClient();
  const lang = await getMyLanguage();
  const params = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(params.month ?? "")
    ? params.month!
    : currentMonthInKarachi();
  const classFilter = params.class ?? "all";

  // رفتار: مدرسہ، شعبے، نام، پتہ اور رسید معلومات ایک ساتھ
  const [mine, allowedSections, madrasaNameRaw, madrasaAddress, receiptInfo] =
    await Promise.all([
      getMyMadrasa(supabase),
      getMyAllowedSections(supabase),
      getMyMadrasaName(supabase),
      getMyMadrasaAddress(supabase),
      getMyMadrasaReceiptInfo(supabase),
    ]);
  const madrasaName = madrasaNameRaw ?? t(lang, "app.name");

  const buildStudentsQuery = (columns: string) =>
    supabase
      .from("students")
      .select(columns)
      .eq("madrasa_id", mine!.madrasaId)
      .eq("status", "active")
      .order("class_name", { ascending: true })
      .order("registration_number", { ascending: true });
  // رفتار (086): طلبہ، شیڈول اور ادا شدہ نشان ایک ساتھ — ادائیگیاں
  // فی طالب علم مجموعے میں آتی ہیں، ساری رسیدیں نہیں
  const fetchStudents = async (): Promise<unknown[]> => {
    if (!mine) return [];
    let res = await fetchAllRows(() =>
      buildStudentsQuery(
        "id, name, father_name, registration_number, class_name, section, department, guardian_phone, whatsapp_number, fee_discount",
      ),
    );
    if (res.error) {
      // SQL 079 نہ چلی ہو تو رعایت کے بغیر فہرست لے لیں
      res = await fetchAllRows(() =>
        buildStudentsQuery(
          "id, name, father_name, registration_number, class_name, section, department, guardian_phone, whatsapp_number",
        ),
      );
    }
    return res.data ?? [];
  };
  const [studentData, { data: scheduleData }, paidRpc] = await Promise.all([
    fetchStudents(),
    fetchAllRows(() =>
      supabase
        .from("fee_schedule")
        .select("department, class_name, amount")
        .eq("status", "active"),
    ),
    mine
      ? supabase.rpc("get_fee_paid_by_student", { p_month: month })
      : Promise.resolve({ data: null, error: null }),
  ]);
  const allStudents = ((studentData ?? []) as unknown as ChallanStudent[]).filter((s) =>
    allowedSections.has((s.section ?? "banat") as never),
  );
  const scheduleEntries = (scheduleData ?? []) as FeeScheduleEntry[];
  const feeOf = (s: ChallanStudent) =>
    feeForStudent(
      scheduleEntries,
      s.department as DepartmentId,
      s.class_name,
      s.fee_discount,
    );
  const fullFeeOf = (s: ChallanStudent) =>
    feeForStudent(scheduleEntries, s.department as DepartmentId, s.class_name);
  const withFee = allStudents.filter((s) => (feeOf(s) ?? 0) > 0);
  const classes = [...new Set(withFee.map((s) => s.class_name).filter(Boolean))] as string[];
  const students =
    classFilter === "all"
      ? withFee
      : withFee.filter((s) => s.class_name === classFilter);

  const paidMap =
    mine && !paidRpc.error ? parsePaidByStudent(paidRpc.data) : null;
  let paidIds: Set<string>;
  if (!mine) {
    paidIds = new Set();
  } else if (paidMap) {
    paidIds = new Set(paidMap.keys());
  } else {
    // پرانا رستہ — SQL 086 نہ چلی ہو تو ساری ادائیگیاں حصوں میں
    const { data: paidData } = await fetchAllRows(() =>
      supabase
        .from("fee_payments")
        .select("student_id")
        .eq("madrasa_id", mine.madrasaId)
        .eq("fee_month", month)
        .eq("status", "active"),
    );
    paidIds = new Set(
      ((paidData ?? []) as { student_id: string }[]).map(
        (p) => p.student_id,
      ),
    );
  }

  const money = (n: number) =>
    t(lang, "common.money", { n: urduNumber(n) });

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/income" />
          <h2>{t(lang, "fee.challan")}</h2>
          <span className="spacer" />
          <PrintButton lang={lang} />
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
          <label className="field">
            <span className="field-label">{t(lang, "col.class")}</span>
            <select className="field-input" name="class" defaultValue={classFilter}>
              <option value="all">{t(lang, "common.all")}</option>
              {classes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </AutoFilterForm>

        {students.length === 0 ? (
          <p className="empty-state">{t(lang, "fee.challan.empty")}</p>
        ) : (
          students.map((s) => {
            const paid = paidIds.has(s.id);
            const discount = Number(s.fee_discount ?? 0);
            const payable = Number(feeOf(s) ?? 0);
            const phone = messagePhone(s.guardian_phone, s.whatsapp_number);
            const message = [
              `السلام علیکم ورحمة الله وبركاته!`,
              `${madrasaName} — فیس چالان`,
              `طالب علم: ${s.name}${s.class_name ? ` — جماعت: ${s.class_name}` : ""}`,
              `مہینہ: ${formatMonthUrdu(month)}`,
              discount > 0
                ? `فیس: ${money(Number(fullFeeOf(s) ?? 0))} — رعایت: ${money(discount)} — قابلِ ادا: ${money(payable)}${paid ? " — ادا شدہ" : ""}`
                : `فیس: ${money(payable)}${paid ? " — ادا شدہ" : ""}`,
            ].join("\n");
            const waLink = phone ? whatsappLink(phone, message) : null;
            return (
              <div className="page-card" key={s.id}>
                <div className="receipt-head">
                  <strong>{madrasaName}</strong>
                  {madrasaAddress ? (
                    <div className="receipt-sub">{madrasaAddress}</div>
                  ) : null}
                  <div className="receipt-title">
                    {t(lang, "fee.challan")} — {formatMonthUrdu(month)}
                  </div>
                  <div className="receipt-wave" />
                </div>
                <div className="detail-rows">
                  <div className="row">
                    <span>{t(lang, "col.name")}</span>
                    <strong>{s.name}</strong>
                  </div>
                  <div className="row">
                    <span>{t(lang, "exam.merit.father")}</span>
                    <strong>{s.father_name ?? "—"}</strong>
                  </div>
                  <div className="row">
                    <span>{t(lang, "col.class")}</span>
                    <strong>{s.class_name ?? "—"}</strong>
                  </div>
                  {discount > 0 ? (
                    <>
                      <div className="row">
                        <span>{t(lang, "fee.challan")}</span>
                        <strong>{money(Number(fullFeeOf(s) ?? 0))}</strong>
                      </div>
                      <div className="row">
                        <span>{t(lang, "fee.discount")}</span>
                        <strong>{money(discount)}</strong>
                      </div>
                      <div className="row">
                        <span>{t(lang, "fee.payable")}</span>
                        <strong>
                          {money(payable)}
                          {paid ? ` — ${t(lang, "fee.challan.paid")}` : ""}
                        </strong>
                      </div>
                    </>
                  ) : (
                    <div className="row">
                      <span>{t(lang, "fee.challan")}</span>
                      <strong>
                        {money(payable)}
                        {paid ? ` — ${t(lang, "fee.challan.paid")}` : ""}
                      </strong>
                    </div>
                  )}
                </div>
                <div className="receipt-foot">
                  <span className="receipt-sign-box">
                    {receiptInfo.signatureUrl ? (
                      <img
                        className="sign-img"
                        src={receiptInfo.signatureUrl}
                        alt=""
                      />
                    ) : null}
                    <span className="receipt-sign-label">
                      {t(lang, "exam.result.sign_mohtamim")}
                    </span>
                  </span>
                  <span className="receipt-sign-box">
                    {receiptInfo.stampUrl ? (
                      <img
                        className="stamp-img"
                        src={receiptInfo.stampUrl}
                        alt=""
                      />
                    ) : null}
                    <span className="receipt-sign-label">
                      {t(lang, "exam.result.sign_issued")}
                    </span>
                  </span>
                </div>
                <div className="form-actions no-print">
                  <SaveSlipImageButton
                    lang={lang}
                    data={{
                      madrasaName,
                      madrasaAddress,
                      title: `${t(lang, "fee.challan")} — ${formatMonthUrdu(month)}`,
                      numberLabel: t(lang, "fee.challan.reg"),
                      numberValue: s.registration_number ?? "—",
                      rows: [
                        [t(lang, "col.name"), s.name],
                        [t(lang, "exam.merit.father"), s.father_name ?? "—"],
                        [t(lang, "col.class"), s.class_name ?? "—"],
                        ...(discount > 0
                          ? [
                              [t(lang, "fee.challan"), money(Number(fullFeeOf(s) ?? 0))],
                              [t(lang, "fee.discount"), money(discount)],
                              [
                                t(lang, "fee.payable"),
                                `${money(payable)}${paid ? ` — ${t(lang, "fee.challan.paid")}` : ""}`,
                              ],
                            ] as [string, string][]
                          : [
                              [
                                t(lang, "fee.challan"),
                                `${money(payable)}${paid ? ` — ${t(lang, "fee.challan.paid")}` : ""}`,
                              ],
                            ] as [string, string][]),
                      ],
                      signatureUrl: receiptInfo.signatureUrl,
                      stampUrl: receiptInfo.stampUrl,
                      filename: `challan-${s.registration_number ?? s.id}-${month}.png`,
                    }}
                  />
                  {waLink ? (
                    <a
                      className="btn-whatsapp"
                      href={waLink}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t(lang, "schedule.whatsapp_send")}
                    </a>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
