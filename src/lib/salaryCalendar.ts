/**
 * مرحلہ 87 — مدرسے کی تنخواہ والی ترتیب: مہینہ عیسوی یا ہجری،
 * ساتھ ہجری تاریخ کی درستگی (موجودہ ہجری مہینہ نکالنے کے لیے)۔
 * SQL 087 نہ چلی ہو تو خانہ نہیں ہوگا — تب عیسوی ہی سمجھا جائے گا
 * اور تنخواہ کا سارا کام پہلے جیسا چلے گا، کچھ نہیں رکے گا۔
 */
import { cache } from "react";
import type { createClient } from "@/lib/supabase/server";
import type { SalaryCalendar } from "@/lib/salaries";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export interface SalaryCalendarSetting {
  calendar: SalaryCalendar;
  hijriOffset: number;
}

export const getSalaryCalendar = cache(
  async (
    supabase: ServerClient,
    madrasaId: string,
  ): Promise<SalaryCalendarSetting> => {
    const fallback: SalaryCalendarSetting = {
      calendar: "gregorian",
      hijriOffset: 0,
    };
    try {
      let { data, error } = await supabase
        .from("madrasa_profile")
        .select("salary_calendar, hijri_offset")
        .eq("madrasa_id", madrasaId)
        .maybeSingle();
      if (error) {
        // SQL 087 نہ چلی ہو تو صرف درستگی لے لیں — حساب عیسوی رہے گا
        const retry = await supabase
          .from("madrasa_profile")
          .select("hijri_offset")
          .eq("madrasa_id", madrasaId)
          .maybeSingle();
        data = retry.data as typeof data;
        error = retry.error;
      }
      if (error || !data) return fallback;
      const row = data as {
        salary_calendar?: string | null;
        hijri_offset?: number | null;
      };
      return {
        calendar: row.salary_calendar === "hijri" ? "hijri" : "gregorian",
        hijriOffset:
          row.hijri_offset === -1 || row.hijri_offset === 1
            ? row.hijri_offset
            : 0,
      };
    } catch {
      return fallback;
    }
  },
);
