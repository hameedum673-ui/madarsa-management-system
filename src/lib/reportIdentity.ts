/**
 * رپورٹ صفحوں (رپورٹس/ماہانہ/سالانہ) کی شناخت ایک جگہ سے —
 * زبان، اجازت والے شعبے، مدرسے کا نام اور پتہ۔
 *
 * Error 1102 درستی: پہلے ہر مددگار اپنی شناخت الگ پوچھتا تھا
 * (auth + profiles کے تین چکر ایک ہی صفحے پر)۔ اب شناخت
 * getMyProfile سے ایک بار آتی ہے (زبان بھی اسی سے) اور نام/پتے
 * کو مدرسے کی شناخت دے دی جاتی ہے، اس لیے وہ دوبارہ نہیں پوچھتے۔
 * فیصلے اور اجازتیں بالکل وہی ہیں جو پہلے تھیں۔
 * یہ فائل صرف سرور صفحوں کے لیے ہے۔
 */
import { getMyLanguage } from "@/lib/language";
import { getMyProfile } from "@/lib/myProfile";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  getMyMadrasaAddress,
  getMyMadrasaName,
  type SectionId,
} from "@/lib/students";
import type { createClient } from "@/lib/supabase/server";
import type { Lang } from "@/i18n/dictionary";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export interface ReportIdentity {
  lang: Lang;
  allowedSections: Set<SectionId>;
  madrasaNameRaw: string | null;
  madrasaAddress: string | null;
  madrasaId: string | null;
}

export async function getReportIdentity(
  supabase: ServerClient,
): Promise<ReportIdentity> {
  const profile = await getMyProfile();
  const [lang, allowedSections, madrasaNameRaw, madrasaAddress] =
    await Promise.all([
      getMyLanguage(),
      getMyAllowedSections(supabase),
      getMyMadrasaName(supabase, profile?.madrasaId ?? null),
      getMyMadrasaAddress(supabase, profile?.madrasaId ?? null),
    ]);
  return {
    lang,
    allowedSections,
    madrasaNameRaw,
    madrasaAddress,
    madrasaId: profile?.madrasaId ?? null,
  };
}
