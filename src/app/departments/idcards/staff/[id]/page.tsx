/**
 * عملے کے ایک فرد کا شناختی کارڈ (14-12-2026)
 * تصویر ہو تو وہی، نہ ہو تو نام کا پہلا حرف۔
 */
import BackButton from "@/components/BackButton";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyMadrasa, getMyMadrasaAddress } from "@/lib/students";
import { todayInKarachi } from "@/lib/attendance";
import type { StaffMember } from "@/lib/staff";
import { getTeacherPhotoUrl } from "@/lib/photos";
import SaveImageButton from "@/app/departments/idcards/[id]/SaveImageButton";
import PersonIdCard from "@/components/PersonIdCard";
import { buildPersonCard, formatCardDate } from "@/lib/personCard";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";

export default async function StaffIdCardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const lang = await getMyLanguage();

  const { data, error } = await supabase
    .from("staff")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !data) notFound();
  const member = data as StaffMember;

  const allowedSections = await getMyAllowedSections(supabase);
  if (!allowedSections.has(member.section)) notFound();

  let madrasaName = t(lang, "app.name");
  const mine = await getMyMadrasa(supabase);
  if (mine) {
    const { data: madrasa } = await supabase
      .from("madrasas")
      .select("name")
      .eq("id", mine.madrasaId)
      .single();
    if (madrasa?.name) madrasaName = madrasa.name as string;
  }
  const madrasaAddress = await getMyMadrasaAddress(supabase);
  const photoUrl = await getTeacherPhotoUrl(supabase, member.photo_path);
  const card = buildPersonCard({
    lang,
    kind: "staff",
    person: member,
    madrasaName,
    madrasaAddress,
    photoUrl,
    issueDate: formatCardDate(todayInKarachi()),
  });

  return (
    <div className="module-view open">
      <div className="page-card idcard-page">
        <div className="page-head no-print">
          <BackButton href={`/departments/staff/${member.id}`} className="no-print" />
          <h2>{t(lang, "idcard.staff_title")}</h2>
        </div>
        <PersonIdCard lang={lang} data={card.screen} />
        <div className="form-actions no-print">
          <SaveImageButton data={card.image} lang={lang} />
        </div>
      </div>
    </div>
  );
}
