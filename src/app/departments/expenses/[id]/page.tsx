/**
 * مرحلہ 16 — خرچ کا واؤچر دیکھنے کا صفحہ (سرور صفحہ)
 * واؤچر پر مدرسے کا نام، واؤچر نمبر، تفصیل، زمرہ، رقم، تاریخ اور طریقہ ہوتا ہے۔
 * غلط خرچ منسوخ کرنے کا بٹن موجود ہے — ریکارڈ حذف نہیں ہوتا۔
 * میز ابھی نہ بنی ہو (migration 012 نہ چلی ہو) تو صاف پیغام دکھایا جاتا ہے۔
 */
import BackButton from "@/components/BackButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyMadrasa, getMyMadrasaAddress, getMyMadrasaReceiptInfo, type SectionId } from "@/lib/students";
import { type Expense } from "@/lib/expenses";
import VoidButton from "@/app/departments/expenses/[id]/VoidButton";
import SaveSlipImageButton, {
  type SlipImageData,
} from "@/components/SaveSlipImageButton";
import { expenseVoucherMessage, whatsappShareLink } from "@/lib/whatsapp";
import { urduDateFromDate, urduNumber } from "@/lib/urduFormat";
import { linkedVoucherSource } from "@/lib/linkedVoucher";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export default async function ExpenseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  // رفتار: زبان، واؤچر، اجازت والے شعبے اور اپنی شناخت ایک ساتھ
  // پوچھیں — جانچوں کی ترتیب نیچے وہی پرانی ہے
  const [lang, { data, error }, allowedSections, mine] = await Promise.all([
    getMyLanguage(),
    supabase.from("expenses").select("*").eq("id", id).single(),
    getMyAllowedSections(supabase),
    getMyMadrasa(supabase),
  ]);

  if ((error as { code?: string } | null)?.code === "42P01") {
    return (
      <div className="module-view open">
        <div className="page-card">
          <div className="page-head">
            <BackButton href="/departments/expenses" />
            <h2>{t(lang, "expense.voucher_title")}</h2>
          </div>
          <p className="empty-state">
            {t(lang, "expenses.table_missing")}
          </p>
        </div>
      </div>
    );
  }
  if (error || !data) {
    notFound();
  }

  const expense = data as Expense;
  // مرحلہ 62 — شعبہ بند ہو تو تفصیل نہیں کھلتی
  if (!allowedSections.has((expense.section ?? "banat") as SectionId)) {
    notFound();
  }
  // رفتار: نام، منسلک واؤچر، پتہ اور رسید معلومات ایک ساتھ پوچھیں
  const [madrasaRes, linked, madrasaAddress, receiptInfo] =
    await Promise.all([
      mine
        ? supabase
            .from("madrasas")
            .select("name")
            .eq("id", mine.madrasaId)
            .single()
        : Promise.resolve({ data: null }),
      // منسلک واؤچر ہو تو منسوخی کا بٹن نہیں، اصل صفحے کا نوٹ آئے گا
      expense.status === "active" && mine
        ? linkedVoucherSource(supabase, mine.madrasaId, expense.id)
        : Promise.resolve(null),
      // مدرسے کا پتہ اپنے عمومی ریکارڈ سے — نہ ہو تو null
      getMyMadrasaAddress(supabase),
      getMyMadrasaReceiptInfo(supabase),
    ]);
  let madrasaName = t(lang, "app.name");
  if (madrasaRes.data?.name) madrasaName = madrasaRes.data.name as string;

  // مرحلہ 40 — تصویر کے لیے وہی قطاریں جو صفحے پر ہیں
  const imageRows: [string, string][] = [
    [t(lang, "exp.col_title"), expense.title],
    [t(lang, "exp.col_category"), t(lang, `exp.cat.${expense.category}`)],
    [
      t(lang, "students.section_filter"),
      t(lang, `section.${expense.section ?? "banat"}`),
    ],
    [
      t(lang, "exp.col_amount"),
      `${urduNumber(expense.amount)} ${t(lang, "audit.detail.currency")}`,
    ],
    [t(lang, "col.date"), formatDate(expense.expense_date)],
    [
      t(lang, "fee.method_label"),
      t(lang, `fee.method.${expense.payment_method}`),
    ],
  ];
  if (expense.note) imageRows.push([t(lang, "fee.form.note"), expense.note]);
  imageRows.push([
    t(lang, "col.status"),
    t(lang, `fee.status.${expense.status}`),
  ]);
  const imageData: SlipImageData = {
    madrasaName,
    madrasaAddress,
    title: t(lang, "expense.voucher_title"),
    numberLabel: t(lang, "exp.col_voucher"),
    numberValue: expense.voucher_number,
    rows: imageRows,
    signatureUrl: receiptInfo.signatureUrl,
    stampUrl: receiptInfo.stampUrl,
    filename: `voucher-${expense.voucher_number}.png`,
  };

  return (
    <div className="module-view open">
      <div className="page-card receipt receipt-slip">
        <div className="page-head no-print">
          <BackButton href="/departments/expenses" />
          <h2>{t(lang, "expense.voucher_title")}</h2>
          <span className="page-count">{expense.voucher_number}</span>
        </div>

        <div className="receipt-head">
          <strong>{madrasaName}</strong>
          {madrasaAddress ? <div className="receipt-sub">{madrasaAddress}</div> : null}
          <div className="receipt-title">{t(lang, "expense.voucher_title")}</div>
          <div className="receipt-wave" />
        </div>

        <div className="detail-rows">
          <div className="row">
            <span>{t(lang, "exp.col_voucher")}</span>
            <span>{expense.voucher_number}</span>
          </div>
          <div className="row">
            <span>{t(lang, "exp.col_title")}</span>
            <span>{expense.title}</span>
          </div>
          <div className="row">
            <span>{t(lang, "exp.col_category")}</span>
            <span>{t(lang, `exp.cat.${expense.category}`)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "students.section_filter")}</span>
            <span>{t(lang, `section.${(expense.section ?? "banat") as SectionId}`)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "exp.col_amount")}</span>
            <span>{t(lang, "common.money", { n: urduNumber(expense.amount) })}</span>
          </div>
          <div className="row">
            <span>{t(lang, "col.date")}</span>
            <span>{formatDate(expense.expense_date)}</span>
          </div>
          <div className="row">
            <span>{t(lang, "fee.method_label")}</span>
            <span>{t(lang, `fee.method.${expense.payment_method}`)}</span>
          </div>
          {expense.note ? (
            <div className="row">
              <span>{t(lang, "fee.form.note")}</span>
              <span>{expense.note}</span>
            </div>
          ) : null}
          <div className="row">
            <span>{t(lang, "col.status")}</span>
            <span>{t(lang, `fee.status.${expense.status}`)}</span>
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
          {expense.status === "active" ? (
            <a
              className="btn-whatsapp"
              href={whatsappShareLink(
                expenseVoucherMessage({
                  madrasaName,
                  title: expense.title,
                  categoryLabel: t(lang, `exp.cat.${expense.category}`),
                  amount: expense.amount,
                  voucherNumber: expense.voucher_number,
                  date: formatDate(expense.expense_date),
                }),
              )}
              target="_blank"
              rel="noreferrer"
            >
              {t(lang, "schedule.whatsapp_send")}
            </a>
          ) : null}
          {expense.status === "active" && !linked ? (
            <VoidButton id={expense.id} lang={lang} />
          ) : null}
        </div>
        {linked ? (
          <p className="sub no-print">{t(lang, `exp.linked.${linked}`)}</p>
        ) : null}
      </div>
    </div>
  );
}
