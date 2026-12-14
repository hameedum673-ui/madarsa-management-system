/** ٹائم ٹیبلوں کی فہرست (14-12-2026) — گرمیوں / سردیوں کے الگ */
import Link from "next/link";
import BackButton from "@/components/BackButton";
import { createClient } from "@/lib/supabase/server";
import { getMyLanguage } from "@/lib/language";
import { t } from "@/i18n/dictionary";
import type { Timetable } from "@/lib/timetable";
import { createTimetable } from "@/app/departments/classes/timetable/actions";
import NewTimetableForm from "@/app/departments/classes/timetable/NewTimetableForm";

export default async function TimetableListPage() {
  const supabase = await createClient();
  const lang = await getMyLanguage();
  const { data, error } = await supabase
    .from("timetables")
    .select("*")
    .order("created_at", { ascending: true });
  const tableMissing = (error as { code?: string } | null)?.code === "42P01";
  const timetables = (data ?? []) as Timetable[];

  return (
    <div className="module-view open">
      <div className="page-card">
        <div className="page-head">
          <BackButton href="/departments/classes" />
          <h2>{t(lang, "timetable.title")}</h2>
        </div>

        {tableMissing ? (
          <p className="empty-state">{t(lang, "timetable.err_sql")}</p>
        ) : timetables.length === 0 ? (
          <p className="empty-state">{t(lang, "timetable.empty")}</p>
        ) : (
          <div className="detail-rows">
            {timetables.map((tt) => (
              <div className="row" key={tt.id}>
                <span>
                  <strong>{tt.name}</strong>
                </span>
                <Link
                  className="btn-ghost"
                  href={`/departments/classes/timetable/${tt.id}`}
                >
                  {t(lang, "common.view")}
                </Link>
              </div>
            ))}
          </div>
        )}

        <NewTimetableForm action={createTimetable} lang={lang} />
      </div>
    </div>
  );
}
