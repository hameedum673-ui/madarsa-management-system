/**
 * استاد / عملے کا شناختی کارڈ (14-12-2026)
 * ڈیزائن طالب علم والے کارڈ جیسا ہی — سمندری سرنامہ، تصویر بائیں،
 * لکھائی دائیں۔ تصویر نہ ہو تو نام کا پہلا حرف۔
 */
import { t, type Lang } from "@/i18n/dictionary";

export interface PersonIdCardData {
  madrasaName: string;
  madrasaAddress: string | null;
  photoUrl: string | null;
  name: string;
  title: string;
  rows: [string, string][];
  footLabel: string;
  footValue: string;
  issueDate: string;
}

export default function PersonIdCard({
  data,
  lang,
}: {
  data: PersonIdCardData;
  lang: Lang;
}) {
  return (
    <div className="idcard">
      <div className="idcard-head">
        <div className="idcard-head-text">
          <strong>{data.madrasaName}</strong>
          {data.madrasaAddress ? (
            <div className="idcard-sub">{data.madrasaAddress}</div>
          ) : null}
        </div>
        <div className="idcard-title">{data.title}</div>
      </div>

      <div className="idcard-body">
        <div className="idcard-fields">
          <div className="idcard-name">{data.name}</div>
          <div className="idcard-rows">
            {data.rows.map(([label, value]) => (
              <div className="row" key={label}>
                <span>{label}:</span>
                <span>{value}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="idcard-photo">
          {data.photoUrl ? (
            <img src={data.photoUrl} alt="" />
          ) : (
            <span className="idcard-initial">
              {data.name.trim().charAt(0)}
            </span>
          )}
        </div>
      </div>

      <div className="idcard-foot">
        <span>
          {data.footLabel}: <strong>{data.footValue}</strong>
        </span>
        <span>{t(lang, "idcard.issued_date", { date: data.issueDate })}</span>
      </div>
    </div>
  );
}
