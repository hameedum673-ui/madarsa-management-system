/**
 * مرحلہ 8 — رسید دیکھنے کا صفحہ (سرور صفحہ)
 * رسید پر مدرسے کا نام، رسید نمبر، طالبہ، مہینہ، رقم، تاریخ اور طریقہ ہوتا ہے۔
 * رسید پرچی جیسی چھوٹی ہے (تنگ اور لمبی)؛ "تصویر محفوظ کریں" سے رسید PNG
 * تصویر کے طور پر محفوظ ہوتی ہے — کوئی PDF نہیں بنتا۔ غلط رسید منسوخ کرنے
 * کا بٹن ویسے ہی موجود ہے۔
 * میز ابھی نہ بنی ہو (migration 006 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import BackButton from "@/components/BackButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyMadrasa, getMyMadrasaAddress, getMyMadrasaReceiptInfo,
  type SectionId,
} from "@/lib/students";
import {
  formatMonthUrdu,
  type FeePayment,
} from "@/lib/fees";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import VoidButton from "@/app/departments/income/fees/[id]/VoidButton";
import SaveReceiptImageButton from "@/app/departments/income/fees/[id]/SaveReceiptImageButton";
import {
  feeReceiptMessage,
  messagePhone,
  whatsappLink,
} from "@/lib/whatsapp";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";

function formatDate(value: string): string {
  return urduDateFromDate(new Date(value));
}

export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const lang = await getMyLanguage();

  const { data, error } = await supabase
    .from("fee_payments")
    .select("*, students(name, father_name, registration_number, section, guardian_phone, whatsapp_number)")
    .eq("id", id)
    .single();

  const tableMissing =
    (error as { code?: string } | null)?.code === "42P01";
  if (tableMissing) {
    return (
      <div className="module-view open">
        <div className="page-card">
          <div className="back-arrow-row">
            <BackButton href="/departments/income/fees" />
          </div>
          <p className="empty-state">
            {t(lang, "fees.table_missing")}
          </p>
        </div>
      </div>
    );
  }
  if (error || !data) notFound();

  const payment = data as FeePayment & {
    students: {
      name: string;
      father_name: string;
      registration_number: string;
      section: string;
      guardian_phone: string | null;
      whatsapp_number: string | null;
    } | null;
  };
  // مرحلہ 54 — بند شعبے کی فیس نہیں کھلے گی
  const allowedSections = await getMyAllowedSections(supabase);
  if (
    !allowedSections.has(
      (payment.students?.section ?? "banat") as SectionId,
    )
  )
    notFound();

  // مدرسے کا نام رسید پر دکھانے کے لیے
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
  // مدرسے کا پتہ اپنے عمومی ریکارڈ سے — نہ ہو تو null
  const madrasaAddress = await getMyMadrasaAddress(supabase);
  const receiptInfo = await getMyMadrasaReceiptInfo(supabase);

  // فیس رسید WhatsApp پر — منسوخ رسید پر بٹن نہیں آتا
  const receiptWhatsappLink =
    payment.status === "active"
      ? whatsappLink(
          messagePhone(
            payment.students?.guardian_phone,
            payment.students?.whatsapp_number,
          ),
          feeReceiptMessage({
            madrasaName,
            studentName: payment.students?.name ?? "—",
            monthUrdu: formatMonthUrdu(payment.fee_month),
            amount: payment.amount,
            receiptNumber: payment.receipt_number,
          }),
        )
      : null;

  return (
    <div className="module-view open">
      <div className="page-card receipt receipt-slip">
        <div className="page-head no-print">
          <BackButton href="/departments/income/fees" className="no-print" />
          <h2>{t(lang, "fee.receipt_title")}</h2>
          <span className="page-count">{payment.receipt_number}</span>
        </div>

        <div className="receipt-head">
          <strong>{madrasaName}</strong>
          {madrasaAddress ? <div className="receipt-sub">{madrasaAddress}</div> : null}
          <div className="receipt-title">{t(lang, "fee.receipt_title")}</div>
          <div className="receipt-wave" />
        </div>

        <div className="detail-rows">
          <div className="row">
<span>{t(lang, "col.receipt")}</span>
            <span>{payment.receipt_number}</span>
          </div>
          <div className="row">
<span>{t(lang, "col.student")}</span>
            <span>{payment.students?.name ?? "—"}</span>
          </div>
          <div className="row">
<span>{t(lang, "col.father")}</span>
            <span>{payment.students?.father_name ?? "—"}</span>
          </div>
          <div className="row">
<span>{t(lang, "col.reg")}</span>
            <span>{payment.students?.registration_number ?? "—"}</span>
          </div>
          <div className="row">
<span>{t(lang, "fees.month")}</span>
            <span>{formatMonthUrdu(payment.fee_month)}</span>
          </div>
          <div className="row">
<span>{t(lang, "fee.amount_label")}</span>
            <span>
              {t(lang, "common.money", {
                n: urduNumber(payment.amount),
              })}
            </span>
          </div>
          <div className="row">
<span>{t(lang, "fee.date_label")}</span>
            <span>{formatDate(payment.payment_date)}</span>
          </div>
          <div className="row">
<span>{t(lang, "fee.method_label")}</span>
            <span>{t(lang, `fee.method.${payment.payment_method}`)}</span>
          </div>
          {payment.note ? (
            <div className="row">
  <span>{t(lang, "fee.form.note")}</span>
              <span>{payment.note}</span>
            </div>
          ) : null}
          <div className="row">
<span>{t(lang, "col.status")}</span>
            <span>{t(lang, `fee.status.${payment.status}`)}</span>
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
          <SaveReceiptImageButton
            data={{
              madrasaName,
              madrasaAddress,
              receiptNumber: payment.receipt_number,
              studentName: payment.students?.name ?? "—",
              fatherName: payment.students?.father_name ?? "—",
              registrationNumber: payment.students?.registration_number ?? "—",
              monthLabel: formatMonthUrdu(payment.fee_month),
              amountLabel: `${urduNumber(payment.amount)} ${t(lang, "audit.detail.currency")}`,
              paymentDate: formatDate(payment.payment_date),
              paymentMethodLabel: t(lang, `fee.method.${payment.payment_method}`),
              note: payment.note,
              statusLabel: t(lang, `fee.status.${payment.status}`),
              signatureUrl: receiptInfo.signatureUrl,
              stampUrl: receiptInfo.stampUrl,
            }}
            lang={lang}
          />
          {receiptWhatsappLink ? (
            <a
              className="btn-whatsapp"
              href={receiptWhatsappLink}
              target="_blank"
              rel="noreferrer"
            >
              {t(lang, "schedule.whatsapp_send")}
            </a>
          ) : null}
          {payment.status === "active" ? (
            <VoidButton id={payment.id} lang={lang} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
