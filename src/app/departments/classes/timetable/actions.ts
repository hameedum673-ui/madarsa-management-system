"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isModuleAllowedForMe } from "@/lib/permissions";
import { isLang, t, type Lang } from "@/i18n/dictionary";
import { getMyMadrasa } from "@/lib/students";
import { getActiveClasses } from "@/lib/classes";
import { defaultTimetableData, type TimetableData } from "@/lib/timetable";

function formLang(formData: FormData): Lang {
  const v = formData.get("lang");
  return isLang(v) && v !== "en" ? v : "ur";
}

type Result = { ok: true; id?: string } | { error: string };

export async function createTimetable(formData: FormData): Promise<Result> {
  const lang = formLang(formData);
  const name =
    typeof formData.get("name") === "string"
      ? (formData.get("name") as string).trim().slice(0, 100)
      : "";
  if (!name) return { error: t(lang, "timetable.name") };

  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "classes"))) {
    return { error: t(lang, "common.not_allowed") };
  }

  const classes = await getActiveClasses(supabase);
  const classNames = [...new Set(classes.map((c) => c.name))];
  const { data, error } = await supabase
    .from("timetables")
    .insert({
      madrasa_id: mine.madrasaId,
      name,
      data: defaultTimetableData(classNames),
      created_by: mine.userId,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "42P01") return { error: t(lang, "timetable.err_sql") };
    return { error: t(lang, "student.err.update_failed") };
  }
  revalidatePath("/departments/classes/timetable");
  return { ok: true, id: data.id as string };
}

export async function saveTimetable(
  id: string,
  name: string,
  data: TimetableData,
  lang: Lang,
): Promise<Result> {
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "classes"))) {
    return { error: t(lang, "common.not_allowed") };
  }
  const { error } = await supabase
    .from("timetables")
    .update({
      name: name.trim().slice(0, 100),
      data,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("madrasa_id", mine.madrasaId);
  if (error) return { error: t(lang, "student.err.update_failed") };
  revalidatePath(`/departments/classes/timetable/${id}`);
  revalidatePath("/departments/classes/timetable");
  return { ok: true };
}

export async function deleteTimetable(id: string, lang: Lang): Promise<Result> {
  const supabase = await createClient();
  const mine = await getMyMadrasa(supabase);
  if (!mine) return { error: t(lang, "common.not_logged_in") };
  if (!(await isModuleAllowedForMe(supabase, "classes"))) {
    return { error: t(lang, "common.not_allowed") };
  }
  const { error } = await supabase
    .from("timetables")
    .delete()
    .eq("id", id)
    .eq("madrasa_id", mine.madrasaId);
  if (error) return { error: t(lang, "student.err.update_failed") };
  revalidatePath("/departments/classes/timetable");
  return { ok: true };
}
