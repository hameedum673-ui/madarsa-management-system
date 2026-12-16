/**
 * مرحلہ 19 — زکوٰۃ اندراج کی تفصیل (سرور صفحہ)
 * غلط اندراج منسوخ کرنے کا بٹن موجود ہے — ریکارڈ حذف نہیں ہوتا۔
 * میز ابھی نہ بنی ہو (migration 013 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import BackButton from "@/components/BackButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyMadrasa, getMyMadrasaReceiptInfo, type SectionId } from "@/lib/students";
import { type ZakatRecord } from "@/lib/zakat";
import VoidButton from "@/app/departments/zakat/[id]/VoidButton";
import IncomeReceipt, {
  type IncomeReceiptData,
} from "@/components/IncomeReceipt";
import SaveIncomeReceiptImageButton from "@/components/SaveIncomeReceiptImageButton";
import { amountInUrduWords } from "@/lib/urduWords";
import { donorThanksMessage, whatsappLink } from "@/lib/whatsapp";
import { urduDateFromDate } from "@/lib/urduFormat";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function ZakatDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const lang = await getMyLanguage();

  const { data, error } = await supabase
    .from("zakat_records")
    .select("*")
    .eq("id", id)
    .single();

  if ((error as { code?: string } | null)?.code === "42P01") {
    return (
      <div className="module-view open">
        <div className="page-card">
          <div className="page-head">
            <BackButton href="/departments/income/funds/new" />
            <h2>{t(lang, "zakat.detail_title")}</h2>
          </div>
          <p className="empty-state">{t(lang, "zakat.table_missing")}</p>
        </div>
      </div>
    );
  }
  if (error || !data) {
    notFound();
  }

  const record = data as ZakatRecord;
  // مرحلہ 62 — شعبہ بند ہو تو تفصیل نہیں کھلتی
  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has((record.section ?? "banat") as SectionId)) {
    notFound();
  }
  const mine = await getMyMadrasa(supabase);
  let madrasaName = t(lang, "app.name");
  if (mine) {
    const { data: madrasa } = await supabase
      .from("madrasas")
      .select("name")
      .eq("id", mine.madrasaId)
      .single();
    if (madrasa?.name) madrasaName = madrasa.name as string;
  }
  // مدرسے کی معلومات رسید کے لیے — پتہ، لوگو، فون
  const receiptInfo = await getMyMadrasaReceiptInfo(supabase);

  const receiptData: IncomeReceiptData = {
    madrasaName,
    madrasaAddress: receiptInfo.address,
    logoUrl: receiptInfo.logoUrl,
    phone: receiptInfo.phone,
    title: t(lang, "slip.zakat_title"),
    receiptNumber: record.receipt_number,
    date: formatDate(record.record_date),
    personName: record.person_name,
    sectionLabel: t(lang, `section.${record.section ?? "banat"}`),
    amount: record.amount,
    amountWords: amountInUrduWords(record.amount),
    headLabel: t(lang, "module.zakat"),
    methodLabel: t(lang, `fee.method.${record.payment_method}`),
    note: record.note,
    statusLabel: t(lang, `fee.status.${record.status}`),
    signatureUrl: receiptInfo.signatureUrl,
    stampUrl: receiptInfo.stampUrl,
    voided: record.status !== "active",
  };

  // شکریے کا WhatsApp — نمبر ہو اور رسید منسوخ نہ ہو تو
  const thanksLink =
    record.status === "active" && record.donor_phone
      ? whatsappLink(
          record.donor_phone,
          donorThanksMessage({
            madrasaName,
            personName: record.person_name,
            headLabel: receiptData.headLabel,
            amount: record.amount,
            receiptNumber: record.receipt_number,
          }),
        )
      : null;

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/income/funds/new" />
          <h2>{t(lang, "zakat.detail_title")}</h2>
          <span className="page-count">{record.receipt_number}</span>
        </div>

        <IncomeReceipt lang={lang} data={receiptData} />

        <div className="form-actions no-print">
          <SaveIncomeReceiptImageButton data={receiptData} filename={`receipt-${record.receipt_number}.png`} lang={lang} />
          {thanksLink ? (
            <a className="btn-whatsapp" href={thanksLink} target="_blank" rel="noreferrer">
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
