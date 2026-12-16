/**
 * رفتار کی دوسری درستی (2026-12-12) — شناخت ایک بار
 * مسئلہ: ہر صفحہ کھلتے وقت "آپ کون ہیں، زبان کیا ہے، اجازت ہے یا
 * نہیں" والے سوال سرور سے بار بار الگ الگ پوچھے جاتے تھے — ایک
 * صفحے پر تقریباً 20 چکر۔ اب شناخت صفحہ کھلتے وقت صرف ایک بار
 * پوچھی جاتی ہے (React cache — اسی درخواست میں دوبارہ نہیں) اور
 * زبان/کردار/مدرسہ سب اسی ایک جواب سے ملتے ہیں۔
 * فیصلے بالکل ویسے ہی ہیں جیسے پہلے تھے — صرف سوال کم ہو گئے۔
 */
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type MyProfile = {
  userId: string;
  email: string | null;
  isAnonymous: boolean;
  madrasaId: string | null;
  role: string | null;
  language: string | null;
};

/**
 * لاگ اِن صارف کی شناخت + پروفائل — ایک درخواست میں ایک بار۔
 * لاگ اِن نہ ہو تو null۔ پروفائل نہ ہو تو madrasaId/role/language
 * خالی رہتے ہیں (پرانے مددگاروں والا ہی رویہ)۔
 */
export const getMyProfile = cache(async (): Promise<MyProfile | null> => {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    let { data, error } = await supabase
      .from("profiles")
      .select("madrasa_id, role, language")
      .eq("id", user.id)
      .maybeSingle();
    if (error) {
      // language والا خانہ نہ ہو (پرانی migration) تو اس کے بغیر لیں —
      // مدرسہ اور کردار پھر بھی مل جائیں، شناخت نہ رکے۔
      const retry = await supabase
        .from("profiles")
        .select("madrasa_id, role")
        .eq("id", user.id)
        .maybeSingle();
      data = retry.data as typeof data;
    }
    const p = data as {
      madrasa_id?: string | null;
      role?: string | null;
      language?: string | null;
    } | null;
    return {
      userId: user.id,
      email: user.email ?? null,
      isAnonymous: user.is_anonymous === true,
      madrasaId: p?.madrasa_id ?? null,
      role: p?.role ?? null,
      language: p?.language ?? null,
    };
  } catch {
    return null;
  }
});
