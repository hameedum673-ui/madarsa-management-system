/**
 * مرحلہ 48 + مرحلہ 49 — آمدنی کا ریکارڈ: حب (سرور صفحہ)
 * ڈیش بورڈ پر "آمدنی کا ریکارڈ" بٹن اسی صفحے پر آتا ہے۔ اندر دو حصے ہیں:
 *   فیس — فیسوں کی فہرست + شیڈول
 *   زکوٰۃ، عشر اور عطیات — ملا ہوا صفحہ (مد کے حساب سے)
 * وکالت کا اصول: زکوٰۃ اور عشر آمدنی میں شامل ہیں اور بیلنس میں گنے
 * جاتے ہیں (صرف وصولی)۔ تقسیم ختم ہے۔
 * اجازتیں الگ الگ ہی رہتی ہیں — ہر حصہ صرف اسی کو نظر آئے گا جسے اس
 * کی اجازت ہے؛ جسے دونوں کی اجازت نہیں ہے، وہ یہ صفحہ نہیں کھول سکتا۔
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import BackButton from "@/components/BackButton";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import {
  allocateIncomeRemaining,
  parseIncomeTotals,
  type IncomeTotals,
} from "@/lib/incomeTotals";
import { getMyAllowedSections } from "@/lib/permissions";
import { type SectionId } from "@/lib/students";
import { isAppAdmin } from "@/lib/approval";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { urduNumber } from "@/lib/urduFormat";

export default async function IncomeHubPage() {
  const supabase = await createClient();

  // رفتار (SQL 083): مجموعے ایک سوال میں — اجازتوں کی جانچ کے ساتھ
  // ہی شروع کر دیں۔ RPC نہ چلے (SQL 083 ابھی نہیں چلی) یا شکل ٹھیک
  // نہ ہو تو null آئے گا اور نیچے پرانا رستہ چلے گا۔
  const totalsP: Promise<IncomeTotals | null> = (async () => {
    try {
      const { data, error } = await supabase.rpc("get_income_totals");
      if (error) return null;
      return parseIncomeTotals(data);
    } catch {
      return null;
    }
  })();

  const lang = await getMyLanguage();
  const admin = await isAppAdmin(supabase);

  let incomeAllowed = true;
  let zakatAllowed = true;
  let ushrAllowed = true;
  let donationsAllowed = true;
  if (!admin) {
    // رفتار کی دوسری درستی: چاروں اجازتیں ایک ساتھ پوچھی جاتی ہیں
    const [
      { data: iAllowed },
      { data: zAllowed },
      { data: uAllowed },
      { data: dAllowed },
    ] = await Promise.all([
      supabase.rpc("my_module_allowed", { p_module: "income" }),
      supabase.rpc("my_module_allowed", { p_module: "zakat" }),
      supabase.rpc("my_module_allowed", { p_module: "ushr" }),
      supabase.rpc("my_module_allowed", { p_module: "donations" }),
    ]);
    // فنکشن نہ چلا تو اجازت ہے — پرانا کام نہیں رکتا
    incomeAllowed = iAllowed !== false;
    zakatAllowed = zAllowed !== false;
    ushrAllowed = uAllowed !== false;
    donationsAllowed = dAllowed !== false;
  }

  // چاروں کی اجازت نہیں ہے → ڈیش بورڈ پر واپس
  if (
    !incomeAllowed &&
    !zakatAllowed &&
    !ushrAllowed &&
    !donationsAllowed
  ) {
    redirect("/");
  }

  const fundsAllowed = zakatAllowed || ushrAllowed || donationsAllowed;

  // پہلے RPC والے مجموعے؛ نہ ملیں تو پرانا رستہ (ساری قطاریں)
  let totals = await totalsP;
  if (!totals) {
    totals = await fetchIncomeTotalsLegacy(supabase, {
      income: incomeAllowed,
      zakat: zakatAllowed,
      ushr: ushrAllowed,
      donations: donationsAllowed,
    });
  }
  const feesCount = incomeAllowed ? totals.feesCount : null;

  // موجودہ باقی — خرچ ترتیب سے منہا: زکوٰۃ، عشر، عطیات، فیس
  // (تفصیل src/lib/incomeTotals.ts میں — اصول وہیں ایک جگہ ہے)
  const {
    feesRemaining,
    zakatRemaining,
    ushrRemaining,
    donationsRemaining,
    totalBalance,
  } = allocateIncomeRemaining(totals, {
    income: incomeAllowed,
    zakat: zakatAllowed,
    ushr: ushrAllowed,
    donations: donationsAllowed,
  });

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton />
          <h2>{t(lang, "module.income")}</h2>
        </div>

        {incomeAllowed ? (
          <>
            <h3 className="form-section-title">{t(lang, "income.sec_fees")}</h3>
            <p className="sub">
{t(lang, "income.sec_fees_desc")}
            </p>
            <div className="detail-rows">
              <div className="row">
                <span>{t(lang, "income.total_fees")}</span>
                <strong>
                  {feesRemaining === null
                    ? "—"
                    : t(lang, "income.fees_total_line", {
                        total: urduNumber(feesRemaining),
                        count: urduNumber((feesCount ?? 0)),
                      })}
                </strong>
              </div>
            </div>
            <div className="form-actions">
              <Link className="btn-primary" href="/departments/income/fees">
{t(lang, "income.view_fees")}
              </Link>
              <Link className="btn-ghost" href="/departments/income/challan">
{t(lang, "fee.challan")}
              </Link>
              <Link
                className="btn-ghost"
                href="/departments/income/class-summary"
              >
{t(lang, "fee.class_summary")}
              </Link>
              <Link
                className="btn-ghost"
                href="/departments/income/schedule"
              >
{t(lang, "income.view_schedule")}
              </Link>
            </div>
          </>
        ) : null}

        {fundsAllowed ? (
          <>
            <h3 className="form-section-title">{t(lang, "income.sec_funds")}</h3>
            <p className="sub">
{t(lang, "income.sec_funds_desc")}
            </p>
            <div className="detail-rows">
              {zakatAllowed ? (
                <div className="row">
                  <span>{t(lang, "income.total_zakat")}</span>
                  <strong>
                    {zakatRemaining === null
                      ? "—"
                      : t(lang, "common.money", {
                        n: urduNumber(zakatRemaining),
                      })}
                  </strong>
                </div>
              ) : null}
              {ushrAllowed ? (
                <div className="row">
                  <span>{t(lang, "income.total_ushr")}</span>
                  <strong>
                    {ushrRemaining === null
                      ? "—"
                      : t(lang, "common.money", {
                        n: urduNumber(ushrRemaining),
                      })}
                  </strong>
                </div>
              ) : null}
              {donationsAllowed ? (
                <div className="row">
                  <span>{t(lang, "income.total_donations")}</span>
                  <strong>
                    {donationsRemaining === null
                      ? "—"
                      : t(lang, "common.money", {
                        n: urduNumber(donationsRemaining),
                      })}
                  </strong>
                </div>
              ) : null}
            </div>
            <div className="form-actions">
              <Link className="btn-primary" href="/departments/income/funds">
{t(lang, "income.view_funds")}
              </Link>
              <Link className="btn-ghost" href="/departments/income/donors">
{t(lang, "donors.title")}
              </Link>
            </div>
          </>
        ) : null}

        <div className="form-actions">
          <Link className="btn-ghost" href="/departments/income/import">
            {t(lang, "fin_import.income.link")}
          </Link>
        </div>

        {totalBalance !== null ? (
          <div className="detail-rows">
            <div className="row">
              <span>{t(lang, "income.total_balance")}</span>
              <strong>
                {t(lang, "common.money", {
                  n: urduNumber(totalBalance),
                })}
              </strong>
            </div>
          </div>
        ) : null}
        <p className="sub">{t(lang, "income.remaining_note")}</p>
      </div>
    </div>
  );
}

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * پرانا رستہ (حفاظتی جال): RPC نہ چلے تو ساری قطاریں منگوا کر
 * مجموعے یہیں بنتے ہیں — بالکل پہلے جیسا حساب، صرف اجازت والے
 * شعبے (بنین/بنات) کا ریکارڈ، شعبہ خالی ہو تو بنات۔
 */
async function fetchIncomeTotalsLegacy(
  supabase: ServerClient,
  allowed: {
    income: boolean;
    zakat: boolean;
    ushr: boolean;
    donations: boolean;
  },
): Promise<IncomeTotals> {
  const allowedSections = await getMyAllowedSections(supabase);

  let feesTotal: number | null = null;
  let feesCount: number | null = null;
  let zakatTotal: number | null = null;
  let ushrTotal: number | null = null;
  let donationsTotal: number | null = null;

  // رفتار کی دوسری درستی: پانچوں سوال ایک ساتھ — پہلے ایک کے بعد
  // ایک تھے، ہر سوال سرور کا الگ چکر تھا۔
  const [feesRes, zakatRes, ushrRes, donationsRes, expensesRes] =
    await Promise.all([
      // مجموعے 1000 قطاروں پر نہ رکیں — حصوں میں لیں (fetchAllRows)
      allowed.income
        ? fetchAllRows(() =>
            supabase
              .from("fee_payments")
              .select("amount, students(section)")
              .eq("status", "active"),
          )
        : Promise.resolve(null),
      allowed.zakat
        ? fetchAllRows(() =>
            supabase
              .from("zakat_records")
              .select("kind, amount, section")
              .eq("status", "active"),
          )
        : Promise.resolve(null),
      allowed.ushr
        ? fetchAllRows(() =>
            supabase
              .from("ushr_records")
              .select("kind, amount, section")
              .eq("status", "active"),
          )
        : Promise.resolve(null),
      allowed.donations
        ? fetchAllRows(() =>
            supabase
              .from("donations")
              .select("amount, section")
              .eq("status", "active"),
          )
        : Promise.resolve(null),
      fetchAllRows(() =>
        supabase
          .from("expenses")
          .select("amount, section")
          .eq("status", "active"),
      ),
    ]);

  if (feesRes) {
    // مرحلہ 62 — فیس بھی صرف اجازت والے شعبے کی
    const rows = ((feesRes.data ?? []) as unknown as {
      amount: number;
      students: { section: string } | null;
    }[]).filter((r) =>
      allowedSections.has((r.students?.section ?? "banat") as SectionId),
    );
    feesTotal = rows.reduce((sum, r) => sum + (r.amount ?? 0), 0);
    feesCount = rows.length;
  }
  if (zakatRes) {
    // مرحلہ 62 — زکوٰۃ بھی صرف اجازت والے شعبے کی
    const rows = ((zakatRes.data ?? []) as {
      kind: string;
      amount: number;
      section: string | null;
    }[]).filter((r) =>
      allowedSections.has((r.section ?? "banat") as SectionId),
    );
    // مرحلہ 49 — تقسیم ختم: صرف "وصولی" گنی جاتی ہے
    zakatTotal = rows
      .filter((r) => r.kind === "received")
      .reduce((sum, r) => sum + (r.amount ?? 0), 0);
  }
  if (ushrRes && !ushrRes.error) {
    // مرحلہ 62 — عشر بھی صرف اجازت والے شعبے کا
    // (میز نہ بنی ہو تو عشر کا حصہ خالی رقم دکھائے گا)
    const rows = ((ushrRes.data ?? []) as {
      kind: string;
      amount: number;
      section: string | null;
    }[]).filter((r) =>
      allowedSections.has((r.section ?? "banat") as SectionId),
    );
    ushrTotal = rows
      .filter((r) => r.kind === "received")
      .reduce((sum, r) => sum + (r.amount ?? 0), 0);
  }
  if (donationsRes) {
    // مرحلہ 62 — عطیات بھی صرف اجازت والے شعبے کے
    const rows = ((donationsRes.data ?? []) as {
      amount: number;
      section: string | null;
    }[]).filter((d) =>
      allowedSections.has((d.section ?? "banat") as SectionId),
    );
    donationsTotal = rows.reduce((sum, r) => sum + (r.amount ?? 0), 0);
  }

  let expensesTotal = 0;
  {
    const rows = ((expensesRes.data ?? []) as {
      amount: number;
      section: string | null;
    }[]).filter((e) =>
      allowedSections.has((e.section ?? "banat") as SectionId),
    );
    expensesTotal = rows.reduce((sum, r) => sum + (r.amount ?? 0), 0);
  }

  return {
    feesTotal,
    feesCount,
    zakatTotal,
    ushrTotal,
    donationsTotal,
    expensesTotal,
  };
}
