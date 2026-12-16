/**
 * پورے نظام میں تلاش (16-12-2026)
 * نام، رجسٹریشن نمبر، فون یا رسید نمبر لکھیں — طالب علم، استاد،
 * عملہ اور رسیدیں گروپ وار آتی ہیں، ہر نتیجہ اپنے صفحے پر لے جاتا ہے۔
 * اجازت: صرف کھلے ماڈیول نظر آتے ہیں؛ شعبے (بنین/بنات) کی حد
 * طلبہ/اساتذہ/عملے پر لگتی ہے۔ تنخواہ کی رقم کبھی نتیجے میں نہیں
 * آتی — تنخواہ والا واؤچر بھی صرف نمبر اور تاریخ کے ساتھ۔
 * ہر گروپ میں زیادہ سے زیادہ 20 نتیجے، تنگ select — صفحہ ہلکا رہے۔
 */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyProfile } from "@/lib/myProfile";
import { isAppAdmin, isMadrasaOwner } from "@/lib/approval";
import { getMyLanguage } from "@/lib/language";
import {
  normalizeSearchQuery,
  parseReceiptQuery,
  SEARCH_LIMIT,
  type ReceiptPrefix,
} from "@/lib/globalSearch";
import { t, type Lang } from "@/i18n/dictionary";
import { urduDateShort, urduNumber } from "@/lib/urduFormat";

interface PersonRow {
  id: string;
  name: string;
  father_name: string | null;
  class_name?: string | null;
  registration_number?: string;
  phone?: string | null;
  guardian_phone?: string | null;
  position?: string | null;
  section: string;
  department: string;
}

interface ReceiptRow {
  id: string;
  number: string;
  label: string;
  detail: string;
  href: string;
}

/** رسید کے ذریعے: میز، نمبر والا کالم، نام والا کالم، ماڈیول، راستہ */
const RECEIPT_SOURCES: {
  prefix: ReceiptPrefix;
  table: string;
  numberCol: string;
  nameCol: string | null;
  dateCol: string;
  module: string;
  labelKey: string;
  href: (id: string) => string;
}[] = [
  {
    prefix: "R",
    table: "fee_payments",
    numberCol: "receipt_number",
    nameCol: null,
    dateCol: "payment_date",
    module: "income",
    labelKey: "search.receipt.fee",
    href: (id) => `/departments/income/fees/${id}`,
  },
  {
    prefix: "V",
    table: "expenses",
    numberCol: "voucher_number",
    nameCol: "title",
    dateCol: "expense_date",
    module: "expenses",
    labelKey: "search.receipt.expense",
    href: (id) => `/departments/expenses/${id}`,
  },
  {
    prefix: "Z",
    table: "zakat_records",
    numberCol: "receipt_number",
    nameCol: "person_name",
    dateCol: "record_date",
    module: "zakat",
    labelKey: "search.receipt.zakat",
    href: (id) => `/departments/zakat/${id}`,
  },
  {
    prefix: "U",
    table: "ushr_records",
    numberCol: "receipt_number",
    nameCol: "person_name",
    dateCol: "record_date",
    module: "ushr",
    labelKey: "search.receipt.ushr",
    href: (id) => `/departments/ushr/${id}`,
  },
  {
    prefix: "D",
    table: "donations",
    numberCol: "receipt_number",
    nameCol: "donor_name",
    dateCol: "donation_date",
    module: "donations",
    labelKey: "search.receipt.donation",
    href: (id) => `/departments/donations/${id}`,
  },
  {
    prefix: "W",
    table: "welfare_records",
    numberCol: "record_number",
    nameCol: null,
    dateCol: "record_date",
    module: "welfare",
    labelKey: "search.receipt.welfare",
    href: (id) => `/departments/welfare/${id}`,
  },
  {
    prefix: "SE",
    table: "student_expenses",
    numberCol: "record_number",
    nameCol: null,
    dateCol: "expense_date",
    module: "student-exp",
    labelKey: "search.receipt.student_exp",
    href: (id) => `/departments/student-exp/${id}`,
  },
];

function sectionDept(lang: Lang, row: PersonRow): string {
  const parts = [
    t(lang, `section.${row.section}`),
    t(lang, `dept.${row.department}`),
  ].filter((s) => s && !s.startsWith("section.") && !s.startsWith("dept."));
  return parts.join(" — ");
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const sp = await searchParams;
  const rawQ = (sp.q ?? "").trim();
  const q = normalizeSearchQuery(rawQ);
  const receipt = parseReceiptQuery(rawQ);
  const supabase = await createClient();
  const [lang, allowedSections, profile, admin, owner] = await Promise.all([
    getMyLanguage(),
    getMyAllowedSections(supabase),
    getMyProfile(),
    isAppAdmin(supabase),
    isMadrasaOwner(supabase),
  ]);

  // اجازت: بند ماڈیولوں کی فہرست ایک ہی سوال سے (مالک/ایڈمن کو سب)
  const denied = new Set<string>();
  if (!admin && !owner && profile?.email) {
    const { data, error } = await supabase
      .from("user_permissions")
      .select("module, allowed")
      .eq("user_email", profile.email.toLowerCase())
      .eq("allowed", false);
    if (error) {
      // جانچ ناکام — سب بند (fail-closed)، مالک اوپر مستثنیٰ ہے
      for (const s of RECEIPT_SOURCES) denied.add(s.module);
      denied.add("students").add("teachers").add("staff");
    } else {
      for (const r of (data ?? []) as { module: string }[])
        denied.add(r.module);
    }
  }
  const allowed = (m: string) => !denied.has(m);
  const sectionFilter =
    allowedSections.size < 2
      ? ([...allowedSections][0] ?? "__none__")
      : null;

  const searching = q.length >= 2 || receipt !== null;
  let students: PersonRow[] = [];
  let teachers: PersonRow[] = [];
  let staff: PersonRow[] = [];
  const receipts: ReceiptRow[] = [];

  if (searching) {
    const jobs: Promise<void>[] = [];

    if (!receipt) {
      if (allowed("students")) {
        jobs.push(
          (async () => {
            let query = supabase
              .from("students")
              .select(
                "id, name, father_name, registration_number, class_name, guardian_phone, whatsapp_number, section, department",
              )
              .or(
                `name.ilike.%${q}%,father_name.ilike.%${q}%,registration_number.ilike.%${q}%,guardian_phone.ilike.%${q}%,whatsapp_number.ilike.%${q}%`,
              )
              .order("name", { ascending: true })
              .limit(SEARCH_LIMIT);
            if (sectionFilter) query = query.eq("section", sectionFilter);
            const { data } = await query;
            students = (data ?? []) as PersonRow[];
          })(),
        );
      }
      for (const [table, module, set] of [
        ["teachers", "teachers", (r: PersonRow[]) => (teachers = r)],
        ["staff", "staff", (r: PersonRow[]) => (staff = r)],
      ] as const) {
        if (!allowed(module)) continue;
        jobs.push(
          (async () => {
            let query = supabase
              .from(table)
              .select(
                "id, name, father_name, phone, position, section, department",
              )
              .or(
                `name.ilike.%${q}%,father_name.ilike.%${q}%,phone.ilike.%${q}%`,
              )
              .order("name", { ascending: true })
              .limit(SEARCH_LIMIT);
            if (sectionFilter) query = query.eq("section", sectionFilter);
            const { data } = await query;
            set((data ?? []) as PersonRow[]);
          })(),
        );
      }
    }

    for (const src of RECEIPT_SOURCES) {
      if (!allowed(src.module)) continue;
      if (receipt && receipt.prefix !== src.prefix) continue;
      jobs.push(
        (async () => {
          const cols = [
            "id",
            src.numberCol,
            src.dateCol,
            "amount",
            "status",
            ...(src.nameCol ? [src.nameCol] : []),
            ...(src.table === "expenses" ? ["category"] : []),
            ...(src.table === "fee_payments" ? ["fee_month"] : []),
          ].join(", ");
          let query = supabase.from(src.table).select(cols);
          if (receipt) {
            query = query.ilike(src.numberCol, receipt.pattern);
          } else if (src.nameCol) {
            query = query.or(
              `${src.numberCol}.ilike.%${q}%,${src.nameCol}.ilike.%${q}%`,
            );
          } else {
            query = query.ilike(src.numberCol, `%${q}%`);
          }
          const { data } = await query
            .order(src.dateCol, { ascending: false })
            .limit(SEARCH_LIMIT);
          for (const r of (data ?? []) as unknown as Record<
            string,
            unknown
          >[]) {
            const isSalaryVoucher =
              src.table === "expenses" && r.category === "salary";
            const detailParts: string[] = [];
            if (!isSalaryVoucher && src.nameCol && r[src.nameCol])
              detailParts.push(String(r[src.nameCol]));
            if (src.table === "fee_payments" && r.fee_month)
              detailParts.push(String(r.fee_month));
            // تنخواہ کی رقم نتیجے میں کبھی نہیں
            if (!isSalaryVoucher && typeof r.amount === "number")
              detailParts.push(
                `${t(lang, "col.amount")}: ${urduNumber(r.amount)}`,
              );
            if (r[src.dateCol])
              detailParts.push(urduDateShort(String(r[src.dateCol])));
            if (r.status === "voided")
              detailParts.push(t(lang, "search.voided"));
            receipts.push({
              id: String(r.id),
              number: String(r[src.numberCol] ?? ""),
              label: t(lang, src.labelKey),
              detail: detailParts.join(" — "),
              href: src.href(String(r.id)),
            });
          }
        })(),
      );
    }

    await Promise.all(jobs);
    receipts.sort((a, b) => a.number.localeCompare(b.number));
  }

  const total =
    students.length + teachers.length + staff.length + receipts.length;

  const personGroup = (
    titleKey: string,
    rows: PersonRow[],
    href: (id: string) => string,
    extra: (r: PersonRow) => string,
  ) =>
    rows.length === 0 ? null : (
      <div key={titleKey}>
        <h3>
          {t(lang, titleKey)} ({urduNumber(rows.length)})
        </h3>
        <div className="tbl-wrap">
          <table className="tbl">
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link href={href(r.id)}>{r.name}</Link>
                  </td>
                  <td>{r.father_name ?? ""}</td>
                  <td>{extra(r)}</td>
                  <td>{sectionDept(lang, r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/" />
          <h2>{t(lang, "search.title")}</h2>
        </div>

        <AutoFilterForm action="/search" className="att-controls">
          <label className="field">
            <span className="field-label">{t(lang, "search.label")}</span>
            <input
              className="field-input"
              type="search"
              name="q"
              defaultValue={rawQ}
              placeholder={t(lang, "search.placeholder")}
              autoFocus
            />
          </label>
        </AutoFilterForm>

        {!searching ? (
          <p>{t(lang, "search.hint")}</p>
        ) : total === 0 ? (
          <p>{t(lang, "search.empty")}</p>
        ) : (
          <>
            {personGroup(
              "module.students",
              students,
              (id) => `/departments/students/${id}`,
              (r) =>
                [r.registration_number, r.class_name, r.guardian_phone]
                  .filter(Boolean)
                  .join(" — "),
            )}
            {personGroup(
              "module.teachers",
              teachers,
              (id) => `/departments/teachers/${id}`,
              (r) => [r.position, r.phone].filter(Boolean).join(" — "),
            )}
            {personGroup(
              "module.staff",
              staff,
              (id) => `/departments/staff/${id}`,
              (r) => [r.position, r.phone].filter(Boolean).join(" — "),
            )}
            {receipts.length > 0 ? (
              <div>
                <h3>
                  {t(lang, "search.receipts")} ({urduNumber(receipts.length)})
                </h3>
                <div className="tbl-wrap">
                  <table className="tbl">
                    <tbody>
                      {receipts.map((r) => (
                        <tr key={`${r.href}`}>
                          <td>
                            <Link href={r.href}>{r.number}</Link>
                          </td>
                          <td>{r.label}</td>
                          <td>{r.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
