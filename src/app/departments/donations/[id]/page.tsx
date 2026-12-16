/**
 * مرحلہ 20 — عطیے کی تفصیل (سرور صفحہ)
 * غلط اندراج منسوخ کرنے کا بٹن موجود ہے — ریکارڈ حذف نہیں ہوتا۔
 * میز ابھی نہ بنی ہو (migration 014 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import BackButton from "@/components/BackButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyMadrasa, getMyMadrasaReceiptInfo, type SectionId } from "@/lib/students";
import { type Donation } from "@/lib/donations";
import VoidButton from "@/app/departments/donations/[id]/VoidButton";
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

export default async function DonationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const lang = await getMyLanguage();

  const { data, error } = await supabase
    .from("donations")
    .select("*")
    .eq("id", id)
    .single();

  if ((error as { code?: string } | null)?.code === "42P01") {
    return (
      <div className="module-view open">
        <div className="page-card">
          <div className="page-head">
            <BackButton href="/departments/income/funds/new" />
            <h2>{t(lang, "donations.detail_title")}</h2>
          </div>
          <p className="empty-state">{t(lang, "donations.table_missing")}</p>
        </div>
      </div>
    );
  }
  if (error || !data) {
    notFound();
  }

  const donation = data as Donation;
  // مرحلہ 62 — شعبہ بند ہو تو تفصیل نہیں کھلتی
  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has((donation.section ?? "banat") as SectionId)) {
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
    title: t(lang, "slip.donation_title"),
    receiptNumber: donation.receipt_number,
    date: formatDate(donation.donation_date),
    personName: donation.donor_name,
    sectionLabel: t(lang, `section.${donation.section ?? "banat"}`),
    amount: donation.amount,
    amountWords: amountInUrduWords(donation.amount),
    headLabel: t(lang, `donations.kind.${donation.kind}`),
    methodLabel: t(lang, `fee.method.${donation.payment_method}`),
    note: donation.note,
    statusLabel: t(lang, `fee.status.${donation.status}`),
    signatureUrl: receiptInfo.signatureUrl,
    stampUrl: receiptInfo.stampUrl,
    voided: donation.status !== "active",
  };

  // شکریے کا WhatsApp — نمبر ہو اور رسید منسوخ نہ ہو تو
  const thanksLink =
    donation.status === "active" && donation.donor_phone
      ? whatsappLink(
          donation.donor_phone,
          donorThanksMessage({
            madrasaName,
            personName: donation.donor_name,
            headLabel: receiptData.headLabel,
            amount: donation.amount,
            receiptNumber: donation.receipt_number,
          }),
        )
      : null;

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/income/funds/new" />
          <h2>{t(lang, "donations.detail_title")}</h2>
          <span className="page-count">{donation.receipt_number}</span>
        </div>

        <IncomeReceipt lang={lang} data={receiptData} />

        <div className="form-actions no-print">
          <SaveIncomeReceiptImageButton data={receiptData} filename={`receipt-${donation.receipt_number}.png`} lang={lang} />
          {thanksLink ? (
            <a className="btn-whatsapp" href={thanksLink} target="_blank" rel="noreferrer">
              {t(lang, "schedule.whatsapp_send")}
            </a>
          ) : null}
          {donation.status === "active" ? <VoidButton id={donation.id} lang={lang} /> : null}
        </div>
      </div>
    </div>
  );
}
