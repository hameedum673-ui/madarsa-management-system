/**
 * اساتذہ و عملے کے سارے کارڈ ایک ساتھ (14-12-2026)
 * صرف فعال اور اجازت والے شعبے کے — پرنٹ ایک ساتھ، ہر کارڈ کی
 * تصویر الگ بھی محفوظ ہوتی ہے۔
 */
import BackButton from "@/components/BackButton";
import PrintButton from "@/components/PrintButton";
import PersonIdCard from "@/components/PersonIdCard";
import SaveImageButton from "@/app/departments/idcards/[id]/SaveImageButton";
import { createClient } from "@/lib/supabase/server";
import { getMyAllowedSections } from "@/lib/permissions";
import { getMyMadrasa, getMyMadrasaAddress } from "@/lib/students";
import { getTeacherPhotoUrl } from "@/lib/photos";
import { todayInKarachi } from "@/lib/attendance";
import type { Teacher } from "@/lib/teachers";
import type { StaffMember } from "@/lib/staff";
import { buildPersonCard, formatCardDate } from "@/lib/personCard";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import { urduNumber } from "@/lib/urduFormat";

export default async function PeopleIdCardsPage() {
  const supabase = await createClient();
  const [lang, allowedSections] = await Promise.all([
    getMyLanguage(),
    getMyAllowedSections(supabase),
  ]);
  const sections = [...allowedSections];

  const [teachersRes, staffRes] = await Promise.all([
    supabase
      .from("teachers")
      .select("*")
      .eq("status", "active")
      .in("section", sections)
      .order("name"),
    supabase
      .from("staff")
      .select("*")
      .eq("status", "active")
      .in("section", sections)
      .order("name"),
  ]);
  const teachers = (teachersRes.data ?? []) as Teacher[];
  const staff = (staffRes.data ?? []) as StaffMember[];
  const error = teachersRes.error ?? staffRes.error;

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
  const issueDate = formatCardDate(todayInKarachi());
  const [madrasaAddress, teacherPhotos, staffPhotos] = await Promise.all([
    getMyMadrasaAddress(supabase),
    Promise.all(
      teachers.map((teacher) => getTeacherPhotoUrl(supabase, teacher.photo_path)),
    ),
    Promise.all(
      staff.map((member) => getTeacherPhotoUrl(supabase, member.photo_path)),
    ),
  ]);

  const cards = [
    ...teachers.map((teacher, i) => ({
      id: `teacher-${teacher.id}`,
      card: buildPersonCard({
        lang,
        kind: "teacher" as const,
        person: teacher,
        madrasaName,
        madrasaAddress,
        photoUrl: teacherPhotos[i] ?? null,
        issueDate,
      }),
    })),
    ...staff.map((member, i) => ({
      id: `staff-${member.id}`,
      card: buildPersonCard({
        lang,
        kind: "staff" as const,
        person: member,
        madrasaName,
        madrasaAddress,
        photoUrl: staffPhotos[i] ?? null,
        issueDate,
      }),
    })),
  ];

  return (
    <div className="module-view open">
      <div className="page-card idcard-batch-page">
        <div className="page-head no-print">
          <BackButton href="/departments/teachers" className="no-print" />
          <h2>{t(lang, "idcard.people_title")}</h2>
          <span className="page-count">
            {urduNumber(cards.length)}
          </span>
        </div>

        {error ? (
          <p className="empty-state">{t(lang, "common.list_error")}</p>
        ) : cards.length === 0 ? (
          <p className="empty-state">{t(lang, "idcards.empty")}</p>
        ) : (
          <>
            <div className="form-actions no-print">
              <PrintButton lang={lang} />
            </div>
            <div className="idcard-batch">
              {cards.map(({ id, card }) => (
                <div className="idcard-batch-item" key={id}>
                  <PersonIdCard lang={lang} data={card.screen} />
                  <div className="no-print idcard-batch-save">
                    <SaveImageButton lang={lang} data={card.image} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
