/**
 * آمدنی کی رسید — کاغذی رسید جیسی چوڑی رسید (13-12-2026)
 * اوپر رنگین پٹی میں مدرسے کا نام، نیچے پتہ، لوگو اور فون؛
 * تاریخ، رسید نمبر، محترم جناب، رقم ہندسوں اور حروف میں، بمد، دستخط۔
 * عطیات، زکوٰۃ اور عشر — تینوں یہی استعمال کرتے ہیں۔
 */
import { t, type Lang } from "@/i18n/dictionary";
import { urduNumber } from "@/lib/urduFormat";

export interface IncomeReceiptData {
  madrasaName: string;
  madrasaAddress: string | null;
  logoUrl: string | null;
  phone: string | null;
  title: string;
  receiptNumber: string;
  date: string;
  personName: string;
  sectionLabel: string;
  amount: number;
  amountWords: string;
  headLabel: string;
  methodLabel: string;
  note: string | null;
  statusLabel: string;
  voided: boolean;
  signatureUrl?: string | null;
  stampUrl?: string | null;
}

export default function IncomeReceipt({
  data,
  lang,
}: {
  data: IncomeReceiptData;
  lang: Lang;
}) {
  return (
    <div className="income-receipt">
      <div className="ir-head">
        <div className="ir-head-text">
          <strong>{data.madrasaName}</strong>
          {data.madrasaAddress ? (
            <div className="ir-address">{data.madrasaAddress}</div>
          ) : null}
        </div>
        <div className="ir-head-side">
          {data.logoUrl ? (
            <img className="ir-logo" src={data.logoUrl} alt="" />
          ) : null}
          {data.phone ? (
            <div className="ir-phone" dir="ltr">
              {data.phone}
            </div>
          ) : null}
        </div>
      </div>
      <div className="ir-title-row">
        <span className="ir-title">{data.title}</span>
        {data.voided ? (
          <span className="ir-voided">{data.statusLabel}</span>
        ) : null}
      </div>

      <div className="ir-rows">
        <div className="ir-row ir-row-split">
          <span className="ir-cell">
            <span className="ir-label">{t(lang, "col.date")}:</span>
            <span className="ir-value">{data.date}</span>
          </span>
          <span className="ir-cell">
            <span className="ir-label">{t(lang, "col.receipt")}:</span>
            <span className="ir-value">{data.receiptNumber}</span>
          </span>
        </div>
        <div className="ir-row">
          <span className="ir-label">{t(lang, "receipt.respected")}:</span>
          <span className="ir-value ir-name">{data.personName}</span>
        </div>
        <div className="ir-row ir-row-split">
          <span className="ir-cell">
            <span className="ir-label">{t(lang, "col.amount")}:</span>
            <span className="ir-value ir-amount">
              {urduNumber(data.amount)}{" "}
              {t(lang, "audit.detail.currency")}
            </span>
          </span>
          <span className="ir-cell">
            <span className="ir-label">{t(lang, "receipt.words")}:</span>
            <span className="ir-value">{data.amountWords}</span>
          </span>
        </div>
        <div className="ir-row ir-row-split">
          <span className="ir-cell">
            <span className="ir-label">{t(lang, "receipt.head")}:</span>
            <span className="ir-value">{data.headLabel}</span>
          </span>
          <span className="ir-cell">
            <span className="ir-label">
              {t(lang, "students.section_filter")}:
            </span>
            <span className="ir-value">{data.sectionLabel}</span>
          </span>
        </div>
        <div className="ir-row ir-row-split">
          <span className="ir-cell">
            <span className="ir-label">{t(lang, "fee.method_label")}:</span>
            <span className="ir-value">{data.methodLabel}</span>
          </span>
          {data.note ? (
            <span className="ir-cell">
              <span className="ir-label">{t(lang, "fee.form.note")}:</span>
              <span className="ir-value">{data.note}</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="ir-foot">
        <span className="ir-sign-box">
          {data.stampUrl ? (
            <img className="ir-stamp" src={data.stampUrl} alt="" />
          ) : null}
          <span className="ir-sign">{t(lang, "exam.result.sign_issued")}</span>
        </span>
        <span className="ir-sign-box">
          {data.signatureUrl ? (
            <img className="ir-signature" src={data.signatureUrl} alt="" />
          ) : null}
          <span className="ir-sign">
            {t(lang, "receipt.received_by_sign")}
          </span>
        </span>
      </div>
    </div>
  );
}
