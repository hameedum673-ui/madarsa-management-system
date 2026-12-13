/**
 * طالب علم کا پروفیشنل شناختی کارڈ (13-12-2026)
 * ایک کارڈ والا صفحہ اور پوری جماعت والے کارڈ — دونوں یہی استعمال
 * کرتے ہیں تاکہ ڈیزائن ہمیشہ ایک جیسا رہے۔ اردو/عربی RTL۔
 */
import { t, type Lang } from "@/i18n/dictionary";

export interface StudentIdCardData {
  madrasaName: string;
  madrasaAddress: string | null;
  photoUrl: string | null;
  name: string;
  fatherName: string;
  registrationNumber: string;
  departmentLabel: string;
  sectionLabel: string;
  className: string;
  dateOfBirth: string;
  guardianPhone: string;
  issueDate: string;
}

export default function StudentIdCard({
  data,
  lang,
}: {
  data: StudentIdCardData;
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
        <div className="idcard-title">{t(lang, "idcard.title")}</div>
      </div>

      <div className="idcard-body">
        <div className="idcard-fields">
          <div className="idcard-name">{data.name}</div>
          <div className="idcard-rows">
            <div className="row">
              <span>{t(lang, "col.father")}:</span>
              <span>{data.fatherName}</span>
            </div>
            <div className="row">
              <span>{t(lang, "col.class")}:</span>
              <span>{data.className}</span>
            </div>
            <div className="row">
              <span>{t(lang, "col.dept")}:</span>
              <span>
                {data.departmentLabel} — {data.sectionLabel}
              </span>
            </div>
            <div className="row">
              <span>{t(lang, "exam.result.dob")}:</span>
              <span>{data.dateOfBirth}</span>
            </div>
            <div className="row">
              <span>{t(lang, "idcard.guardian_phone")}:</span>
              <span dir="ltr">{data.guardianPhone}</span>
            </div>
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
          {t(lang, "col.reg")}: <strong>{data.registrationNumber}</strong>
        </span>
        <span>{t(lang, "idcard.issued_date", { date: data.issueDate })}</span>
      </div>
    </div>
  );
}
