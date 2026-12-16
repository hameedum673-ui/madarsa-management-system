/**
 * عطیہ دہندگان کا خلاصہ (15-12-2026)
 * زکوٰۃ، عشر اور عطیات کے فعال اندراجات عطیہ دہندہ کے حساب سے
 * اکٹھے — کس نے کتنی بار، کل کتنا دیا۔ اجازت وہی جو آمدنی حب
 * میں ہے: جس مد کی اجازت نہیں، وہ اس خلاصے میں شامل نہیں۔
 */
import { redirect } from "next/navigation";
import BackButton from "@/components/BackButton";
import AutoFilterForm from "@/components/AutoFilterForm";
import PrintButton from "@/components/PrintButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  getMyMadrasa,
  getMyMadrasaName,
  getMyMadrasaAddress,
  type SectionId,
} from "@/lib/students";
import { getCurrentAcademicYear } from "@/lib/academicYears";
import { summarizeDonors, type DonorRecord } from "@/lib/donorSummary";
import { whatsappLink, donorSummaryThanksMessage } from "@/lib/whatsapp";
import { isAppAdmin } from "@/lib/approval";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { urduNumber } from "@/lib/urduFormat";
import { parseDonorSummary } from "@/lib/listTotals";

interface RawRecord {
  person_name?: string;
  donor_name?: string;
  donor_phone: string | null;
  amount: number;
  section: string;
}

export default async function DonorsSummaryPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const supabase = await createClient();
  const params = await searchParams;
  const period = params.period === "year" ? "year" : "all";

  // رفتار: زبان، ایڈمن، مدرسہ، شعبے، نام اور پتہ ایک ساتھ
  const [lang, admin, mine, allowedSections, madrasaNameRaw, madrasaAddress] =
    await Promise.all([
      getMyLanguage(),
      isAppAdmin(supabase),
      getMyMadrasa(supabase),
      getMyAllowedSections(supabase),
      getMyMadrasaName(supabase),
      getMyMadrasaAddress(supabase),
    ]);
  let zakatAllowed = true;
  let ushrAllowed = true;
  let donationsAllowed = true;
  if (!admin) {
    const [{ data: z }, { data: u }, { data: d }] = await Promise.all([
      supabase.rpc("my_module_allowed", { p_module: "zakat" }),
      supabase.rpc("my_module_allowed", { p_module: "ushr" }),
      supabase.rpc("my_module_allowed", { p_module: "donations" }),
    ]);
    zakatAllowed = z !== false;
    ushrAllowed = u !== false;
    donationsAllowed = d !== false;
  }
  if (!zakatAllowed && !ushrAllowed && !donationsAllowed) redirect("/");

  const madrasaName = madrasaNameRaw ?? t(lang, "app.name");
  const year =
    period === "year" && mine
      ? await getCurrentAcademicYear(supabase, mine.madrasaId)
      : null;

  // رفتار (086): عطیہ دہندگان کا خلاصہ ایک سوال میں — سارے اندراج
  // نہیں آتے۔ نہ چلے تو نیچے پرانا رستہ چلے گا۔
  const donorRpc = mine
    ? await supabase.rpc("get_donor_summary", {
        p_from: year ? year.start_date : null,
        p_to: year ? year.end_date : null,
      })
    : null;
  const donorSummary =
    donorRpc && !donorRpc.error ? parseDonorSummary(donorRpc.data) : null;

  let rows: ReturnType<typeof summarizeDonors>["rows"];
  let totals: ReturnType<typeof summarizeDonors>["totals"];
  if (donorSummary) {
    ({ rows, totals } = donorSummary);
  } else {
  const fetchHead = (
    table: string,
    nameColumn: string,
    dateColumn: string,
    allowed: boolean,
  ) => {
    if (!allowed || !mine) return Promise.resolve({ data: [] as RawRecord[] });
    // سارے اندراجات حصوں میں — خلاصہ 1000 پر نہ رکے
    return fetchAllRows(() => {
      let query = supabase
        .from(table)
        .select(`${nameColumn}, donor_phone, amount, section`)
        .eq("madrasa_id", mine.madrasaId)
        .eq("status", "active");
      if (year) {
        query = query
          .gte(dateColumn, year.start_date)
          .lte(dateColumn, year.end_date);
      }
      return query;
    }).then(({ data }) => ({
      data: (data ?? []) as unknown as RawRecord[],
    }));
  };

  const [zakatRows, ushrRows, donationRows] = await Promise.all([
    fetchHead("zakat_records", "person_name", "record_date", zakatAllowed),
    fetchHead("ushr_records", "person_name", "record_date", ushrAllowed),
    fetchHead("donations", "donor_name", "donation_date", donationsAllowed),
  ]);

  const inSection = (r: RawRecord) =>
    allowedSections.has((r.section ?? "banat") as SectionId);
  const records: DonorRecord[] = [
    ...zakatRows.data.filter(inSection).map((r) => ({
      head: "zakat" as const,
      name: r.person_name ?? "",
      phone: r.donor_phone,
      amount: Number(r.amount ?? 0),
    })),
    ...ushrRows.data.filter(inSection).map((r) => ({
      head: "ushr" as const,
      name: r.person_name ?? "",
      phone: r.donor_phone,
      amount: Number(r.amount ?? 0),
    })),
    ...donationRows.data.filter(inSection).map((r) => ({
      head: "donation" as const,
      name: r.donor_name ?? "",
      phone: r.donor_phone,
      amount: Number(r.amount ?? 0),
    })),
  ];
  ({ rows, totals } = summarizeDonors(records));
  }

  const money = (n: number) =>
    n === 0 ? "—" : t(lang, "common.money", { n: urduNumber(n) });
  const num = (n: number) => urduNumber(n);
  const periodLabel =
    period === "year"
      ? `${t(lang, "donors.current_year")}${year ? ` (${year.label})` : ""}`
      : t(lang, "donors.all_time");

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head no-print">
          <BackButton href="/departments/income" />
          <h2>{t(lang, "donors.title")}</h2>
          <span className="spacer" />
          <PrintButton lang={lang} />
        </div>

        <div className="print-only print-sheet-head">
          <h2>{madrasaName}</h2>
          {madrasaAddress ? <p>{madrasaAddress}</p> : null}
          <p>
            {t(lang, "donors.title")} — {periodLabel}
          </p>
        </div>

        <AutoFilterForm className="filter-row no-print">
          <label className="field">
            <span className="field-label">{t(lang, "donors.period")}</span>
            <select
              className="field-input"
              name="period"
              defaultValue={period}
            >
              <option value="all">{t(lang, "donors.all_time")}</option>
              <option value="year">{t(lang, "donors.current_year")}</option>
            </select>
          </label>
        </AutoFilterForm>

        {rows.length === 0 ? (
          <p className="empty-state">{t(lang, "donors.empty")}</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t(lang, "donors.name")}</th>
                  <th>{t(lang, "donors.times")}</th>
                  {zakatAllowed ? <th>{t(lang, "donors.zakat")}</th> : null}
                  {ushrAllowed ? <th>{t(lang, "donors.ushr")}</th> : null}
                  {donationsAllowed ? (
                    <th>{t(lang, "donors.donation")}</th>
                  ) : null}
                  <th>{t(lang, "donors.total")}</th>
                  <th className="no-print" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const link = whatsappLink(
                    r.phone,
                    donorSummaryThanksMessage({
                      madrasaName,
                      personName: r.name,
                      total: r.total,
                      count: r.count,
                    }),
                  );
                  return (
                    <tr key={r.key}>
                      <td>
                        <strong>{r.name}</strong>
                        {r.phone ? (
                          <div className="sub" dir="ltr">
                            {r.phone}
                          </div>
                        ) : null}
                      </td>
                      <td>{num(r.count)}</td>
                      {zakatAllowed ? <td>{money(r.zakat)}</td> : null}
                      {ushrAllowed ? <td>{money(r.ushr)}</td> : null}
                      {donationsAllowed ? <td>{money(r.donation)}</td> : null}
                      <td>
                        <strong>{money(r.total)}</strong>
                      </td>
                      <td className="no-print">
                        {link ? (
                          <a
                            className="btn-whatsapp"
                            href={link}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {t(lang, "donors.thanks")}
                          </a>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
                <tr>
                  <td>
                    <strong>{t(lang, "donors.total")}</strong>
                  </td>
                  <td>
                    <strong>{num(totals.count)}</strong>
                  </td>
                  {zakatAllowed ? (
                    <td>
                      <strong>{money(totals.zakat)}</strong>
                    </td>
                  ) : null}
                  {ushrAllowed ? (
                    <td>
                      <strong>{money(totals.ushr)}</strong>
                    </td>
                  ) : null}
                  {donationsAllowed ? (
                    <td>
                      <strong>{money(totals.donation)}</strong>
                    </td>
                  ) : null}
                  <td>
                    <strong>{money(totals.total)}</strong>
                  </td>
                  <td className="no-print" />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
