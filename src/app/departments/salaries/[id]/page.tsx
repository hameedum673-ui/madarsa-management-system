/**
 * مرحلہ 50 — تنخواہ کی ادائیگی کی تفصیل (سرور صفحہ، صرف ایڈمن)
 * غلط ادائیگی منسوخ کرنے کا بٹن موجود ہے — ریکارڈ حذف نہیں ہوتا،
 * اور اس سے جڑا واؤچر بھی منسوخ ہوتا ہے۔
 * میز ابھی نہ بنی ہو (migration 028 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import BackButton from "@/components/BackButton";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyMadrasa, getMyMadrasaAddress, getMyMadrasaReceiptInfo } from "@/lib/students";
import { isMadrasaOwner } from "@/lib/approval";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { salaryMonthLabel, type SalaryPayment } from "@/lib/salaries";
import VoidButton from "@/app/departments/salaries/[id]/VoidButton";
import SaveSlipImageButton, {
  type SlipImageData,
} from "@/components/SaveSlipImageButton";
import { messagePhone, salaryMessage, whatsappLink } from "@/lib/whatsapp";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function SalaryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  // رفتار — زبان، مالک جانچ اور ریکارڈ اکٹھے؛ اجازت نہ ہو تو واپسی وہی
  const [lang, owner, recordRes] = await Promise.all([
    getMyLanguage(),
    isMadrasaOwner(supabase),
    supabase.from("salary_payments").select("*").eq("id", id).single(),
  ]);
  // حصہ 4 کی درستگی — تنخواہیں مدرسے کے مالک کے لیے ہیں (سپر ایڈمن ہونا ضروری نہیں)
  if (!owner) {
    redirect("/");
  }
  const { data, error } = recordRes;

  if ((error as { code?: string } | null)?.code === "42P01") {
    return (
      <div className="module-view open">
        <div className="page-card">
          <div className="page-head">
            <BackButton href="/departments/salaries" />
            <h2>{t(lang, "salary.detail_title")}</h2>
          </div>
          <p className="empty-state">
            {t(lang, "salaries.table_missing")}
          </p>
        </div>
      </div>
    );
  }
  if (error || !data) {
    notFound();
  }

  const record = data as SalaryPayment;
  // رفتار — شناخت، پتہ اور رسید معلومات اکٹھے
  const [mine, madrasaAddress, receiptInfo] = await Promise.all([
    getMyMadrasa(supabase),
    getMyMadrasaAddress(supabase),
    getMyMadrasaReceiptInfo(supabase),
  ]);
  // مدرسے کا نام، شخص اور جڑا واؤچر — تینوں آزاد، اکٹھے
  const table = record.person_type === "teacher" ? "teachers" : "staff";
  const [madrasaRes, personRes, expenseRes] = await Promise.all([
    mine
      ? supabase
          .from("madrasas")
          .select("name")
          .eq("id", mine.madrasaId)
          .single()
      : Promise.resolve({ data: null }),
    mine
      ? supabase
          .from(table)
          .select("name, phone")
          .eq("id", record.person_id)
          .eq("madrasa_id", mine.madrasaId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    record.expense_id
      ? supabase
          .from("expenses")
          .select("voucher_number")
          .eq("id", record.expense_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  let madrasaName = t(lang, "app.name");
  if (madrasaRes.data?.name) madrasaName = madrasaRes.data.name as string;
  const personName = (personRes.data?.name as string | undefined) ?? "—";
  const personPhone =
    ((personRes.data as { phone?: string | null } | null)?.phone) ?? null;
  const voucherNumber =
    (expenseRes.data?.voucher_number as string | undefined) ?? "—";

  // مرحلہ 80 — کٹوتی ہو تو کل، کٹوتی اور ادا شدہ الگ الگ
  const deduction = record.advance_deduction ?? 0;
  const netAmount = record.amount - deduction;
  // مرحلہ 40 — تصویر کے لیے وہی قطاریں جو صفحے پر ہیں
  const imageRows: [string, string][] = [
    [t(lang, "salary.col_person"), personName],
    [t(lang, "col.type"), t(lang, `salary.person.${record.person_type}`)],
    [t(lang, "salary.col_month"), salaryMonthLabel(record, lang === "ar" ? "ar" : "ur")],
    ...(deduction > 0
      ? ([
          [
            t(lang, "advance.gross"),
            `${urduNumber(record.amount)} ${t(lang, "audit.detail.currency")}`,
          ],
          [
            t(lang, "advance.deduction"),
            `${urduNumber(deduction)} ${t(lang, "audit.detail.currency")}`,
          ],
          [
            t(lang, "advance.net_label"),
            `${urduNumber(netAmount)} ${t(lang, "audit.detail.currency")}`,
          ],
        ] as [string, string][])
      : ([
          [
            t(lang, "exp.col_amount"),
            `${urduNumber(record.amount)} ${t(lang, "audit.detail.currency")}`,
          ],
        ] as [string, string][])),
    [t(lang, "salaries.col_payment_date"), formatDate(record.payment_date)],
    [
      t(lang, "fee.method_label"),
      t(lang, `fee.method.${record.payment_method}`),
    ],
  ];
  if (record.note) imageRows.push([t(lang, "fee.form.note"), record.note]);
  imageRows.push([
    t(lang, "col.status"),
    t(lang, `salary.status.${record.status}`),
  ]);
  const imageData: SlipImageData = {
    madrasaName,
    madrasaAddress,
    title: t(lang, "salary.detail_title"),
    numberLabel: t(lang, "exp.col_voucher"),
    numberValue: voucherNumber,
    rows: imageRows,
    signatureUrl: receiptInfo.signatureUrl,
    stampUrl: receiptInfo.stampUrl,
    filename: `salary-${record.hijri_month ?? record.salary_month}.png`,
  };

  // تنخواہ کا WhatsApp — نمبر درست نہ ہو تو بٹن ہی نہیں آئے گا
  const salaryPhone =
    record.status === "active" ? messagePhone(null, personPhone) : null;
  const salaryLink = salaryPhone
    ? whatsappLink(
        salaryPhone,
        salaryMessage({
          madrasaName,
          personName,
          monthUrdu: salaryMonthLabel(record, lang === "ar" ? "ar" : "ur"),
          amount: netAmount,
        }),
      )
    : null;

  return (
    <div className="module-view open">
      <div className="page-card receipt receipt-slip">
        <div className="page-head no-print">
          <BackButton href="/departments/salaries" />
          <h2>{t(lang, "salary.detail_title")}</h2>
          <span className="page-count">{voucherNumber}</span>
        </div>

        <div className="receipt-head">
          <strong>{madrasaName}</strong>
          {madrasaAddress ? <div className="receipt-sub">{madrasaAddress}</div> : null}
          <div className="receipt-title">{t(lang, "salary.detail_title")}</div>
          <div className="receipt-wave" />
        </div>

        <div className="detail-rows">
          <div className="row">
            <span>{t(lang, "exp.col_voucher")}</span>
            <span>
              {record.expense_id ? (
                <Link href={`/departments/expenses/${record.expense_id}`}>
                  {voucherNumber}
                </Link>
              ) : (
                voucherNumber
              )}
            </span>
          </div>
          <div className="row">
            <span>{t(lang, "salary.col_person")}</span>
            <span>{personName}</span>
          </div>
          <div className="row">
            <span>{t(lang, "col.type")}</span>
            <span>{t(lang, `salary.person.${record.person_type}`)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "salary.col_month")}</span>
            <span>{salaryMonthLabel(record, lang === "ar" ? "ar" : "ur")}</span>
          </div>
          {deduction > 0 ? (
            <>
              <div className="row">
                <span>{t(lang, "advance.gross")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(record.amount),
                  })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "advance.deduction")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(deduction),
                  })}
                </span>
              </div>
              <div className="row">
                <span>{t(lang, "advance.net_label")}</span>
                <span>
                  {t(lang, "common.money", {
                    n: urduNumber(netAmount),
                  })}
                </span>
              </div>
            </>
          ) : (
            <div className="row">
              <span>{t(lang, "exp.col_amount")}</span>
              <span>
                {t(lang, "common.money", {
                  n: urduNumber(record.amount),
                })}
              </span>
            </div>
          )}
          <div className="row">
            <span>{t(lang, "salaries.col_payment_date")}</span>
            <span>{formatDate(record.payment_date)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "fee.method_label")}</span>
            <span>{t(lang, `fee.method.${record.payment_method}`)}</span>
          </div>
          {record.note ? (
            <div className="row">
              <span>{t(lang, "fee.form.note")}</span>
              <span>{record.note}</span>
            </div>
          ) : null}
          <div className="row">
            <span>{t(lang, "col.status")}</span>
            <span>{t(lang, `salary.status.${record.status}`)}</span>
          </div>
        </div>

        <div className="receipt-foot">
          <span className="receipt-sign-box">
            {receiptInfo.signatureUrl ? (
              <img className="sign-img" src={receiptInfo.signatureUrl} alt="" />
            ) : null}
            <span className="receipt-sign-label">
              {t(lang, "exam.result.sign_mohtamim")}
            </span>
          </span>
          <span className="receipt-sign-box">
            {receiptInfo.stampUrl ? (
              <img className="stamp-img" src={receiptInfo.stampUrl} alt="" />
            ) : null}
            <span className="receipt-sign-label">
              {t(lang, "exam.result.sign_issued")}
            </span>
          </span>
        </div>

        <div className="form-actions no-print">
          <SaveSlipImageButton data={imageData} lang={lang} />
          {salaryLink ? (
            <a
              className="btn-whatsapp"
              href={salaryLink}
              target="_blank"
              rel="noreferrer"
            >
              {t(lang, "schedule.whatsapp_send")}
            </a>
          ) : null}
          {record.status === "active" ? (
            <VoidButton id={record.id} lang={lang} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
