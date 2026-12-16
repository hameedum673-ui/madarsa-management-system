/**
 * مرحلہ 4 — طلبہ کی اقسام، لیبل اور مددگار
 * شعبے وہی تین ہیں جو مرحلہ 1 میں منظور ہوئے تھے: حفظ، ناظرہ، درسِ نظامی۔
 * مرحلہ 90 — چوتھا شعبہ: اسکول (مدارس میں جدید تعلیم کا شعبہ)۔
 */
import { cache } from "react";
import type { createClient } from "@/lib/supabase/server";

export type DepartmentId = "hifz" | "nazira" | "dars_e_nizami" | "school";

export const DEPARTMENT_IDS: DepartmentId[] = [
  "hifz",
  "nazira",
  "dars_e_nizami",
  "school",
];

export const DEPARTMENT_LABELS: Record<DepartmentId, string> = {
  hifz: "حفظ",
  nazira: "ناظرہ",
  dars_e_nizami: "درسِ نظامی",
  school: "اسکول",
};

// مرحلہ 51 — بنین / بنات (شعبہ تعلیم سے الگ خانہ)
export type SectionId = "banin" | "banat";

/** مرحلہ 74 — داخلے کی قسم: جدید (نئی طالبہ) / قدیم (واپس آنے والی طالبہ) */
export type AdmissionType = "new" | "returning";

export const SECTION_IDS: SectionId[] = ["banin", "banat"];

export const SECTION_LABELS: Record<SectionId, string> = {
  banin: "بنین",
  banat: "بنات",
};

export type StudentStatus = "active" | "withdrawn";

export const STUDENT_STATUS_LABELS: Record<StudentStatus, string> = {
  active: "فعال",
  withdrawn: "خارج",
};

export interface Student {
  id: string;
  madrasa_id: string;
  registration_number: string;
  name: string;
  father_name: string;
  guardian_name: string | null;
  guardian_phone: string | null;
  whatsapp_number: string | null;
  date_of_birth: string | null;
  department: DepartmentId;
  section: SectionId;
  class_name: string | null;
  admission_date: string;
  admission_type: AdmissionType;
  address: string | null;
  district: string | null;
  photo_path: string | null;
  // ماہانہ فیس رعایت روپوں میں (SQL 079) — پرانے ریکارڈ میں نہ ہو تو صفر
  fee_discount?: number | null;
  status: StudentStatus;
  created_at: string;
  updated_at: string;
}

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * لاگ اِن صارف کا مدرسہ اور صارف شناخت نکالیں۔
 * profiles کی RLS پالیسی صرف اپنا ریکارڈ پڑھنے دیتی ہے، اس لیے یہ محفوظ ہے۔
 * رفتار کی دوسری درستی: cache — ایک درخواست میں بار بار پوچھنے پر
 * سرور کا چکر صرف پہلی بار لگتا ہے، باقی جواب یادداشت سے آتا ہے۔
 */
export const getMyMadrasa = cache(
  async (
    supabase: ServerClient,
  ): Promise<{ madrasaId: string; userId: string } | null> => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const { data } = await supabase
      .from("profiles")
      .select("madrasa_id")
      .eq("id", user.id)
      .single();

    if (!data?.madrasa_id) return null;
    return { madrasaId: data.madrasa_id as string, userId: user.id };
  },
);

/**
 * لاگ اِن صارف کے مدرسے کا پتہ نکالیں (مدرسے کا عمومی ریکارڈ)۔
 * پتہ نہ لکھا ہو، پروفائل نہ بنی ہو یا میز نہ بنی ہو تو null —
 * کال کرنے والا پتہ کی لائن چھپا دے، کسی اور کا پتہ کبھی نہ دکھائے۔
 */
export const getMyMadrasaAddress = cache(
  async (
    supabase: ServerClient,
    // معلوم مدرسہ شناخت دی جائے تو شناخت والا سوال دوبارہ نہیں لگتا؛
    // null کا مطلب ہے معلوم ہے کہ مدرسہ نہیں — تب بھی سوال نہیں۔
    knownMadrasaId?: string | null,
  ): Promise<string | null> => {
    try {
      const madrasaId =
        knownMadrasaId !== undefined
          ? knownMadrasaId
          : (await getMyMadrasa(supabase))?.madrasaId;
      if (!madrasaId) return null;
      const { data, error } = await supabase
        .from("madrasa_profile")
        .select("address")
        .eq("madrasa_id", madrasaId)
        .maybeSingle();
      if (error || !data) return null;
      const address = (data.address as string | undefined)?.trim();
      return address ? address : null;
    } catch {
      return null;
    }
  },
);

/**
 * لاگ اِن صارف کے مدرسے کا نام نکالیں (پرنٹ والے سرنامے کے لیے)۔
 * نام نہ ملے تو null — کال کرنے والا نظام کا نام دکھا دے۔
 */
export const getMyMadrasaName = cache(
  async (
    supabase: ServerClient,
    knownMadrasaId?: string | null,
  ): Promise<string | null> => {
    try {
      const madrasaId =
        knownMadrasaId !== undefined
          ? knownMadrasaId
          : (await getMyMadrasa(supabase))?.madrasaId;
      if (!madrasaId) return null;
      const { data, error } = await supabase
        .from("madrasas")
        .select("name")
        .eq("id", madrasaId)
        .maybeSingle();
      if (error || !data) return null;
      const name = (data.name as string | undefined)?.trim();
      return name ? name : null;
    } catch {
      return null;
    }
  },
);

/**
 * مدرسے کی معلومات رسید کے لیے — پتہ، لوگو، واٹس ایپ نمبر
 * جو نہ ہو وہ null، کسی اور مدرسے کی معلومات کبھی نہیں آتی۔
 */
export interface MadrasaReceiptInfo {
  address: string | null;
  logoUrl: string | null;
  phone: string | null;
  signatureUrl: string | null;
  stampUrl: string | null;
}

/**
 * کسی خاص مدرسے کی رسید معلومات (مثلاً امتحان والے مدرسے کی،
 * لاگ اِن صارف کے مدرسے کی نہیں) — نہ ملے تو سب خالی، کسی اور
 * مدرسے کا پتہ/دستخط کبھی نہیں آئے گا۔
 */
export const getMadrasaReceiptInfo = cache(
  async (
    supabase: ServerClient,
    madrasaId: string,
  ): Promise<MadrasaReceiptInfo> => {
    const empty: MadrasaReceiptInfo = {
      address: null,
      logoUrl: null,
      phone: null,
      signatureUrl: null,
      stampUrl: null,
    };
    try {
      let { data, error } = await supabase
        .from("madrasa_profile")
        .select("address, logo_url, whatsapp, signature_url, stamp_url")
        .eq("madrasa_id", madrasaId)
        .maybeSingle();
      if (error) {
        // SQL 074 نہ چلی ہو تو پرانے خانے ہی لے لیں
        const retry = await supabase
          .from("madrasa_profile")
          .select("address, logo_url, whatsapp")
          .eq("madrasa_id", madrasaId)
          .maybeSingle();
        data = retry.data as typeof data;
        error = retry.error;
      }
      if (error || !data) return empty;
      const clean = (v: unknown) =>
        typeof v === "string" && v.trim() ? v.trim() : null;
      return {
        address: clean(data.address),
        logoUrl: clean(data.logo_url),
        phone: clean(data.whatsapp),
        signatureUrl: clean(data.signature_url),
        stampUrl: clean(data.stamp_url),
      };
    } catch {
      return empty;
    }
  },
);

/** لاگ اِن صارف کے اپنے مدرسے کی رسید معلومات */
export const getMyMadrasaReceiptInfo = cache(
  async (supabase: ServerClient): Promise<MadrasaReceiptInfo> => {
    const empty: MadrasaReceiptInfo = {
      address: null,
      logoUrl: null,
      phone: null,
      signatureUrl: null,
      stampUrl: null,
    };
    try {
      const mine = await getMyMadrasa(supabase);
      if (!mine) return empty;
      return await getMadrasaReceiptInfo(supabase, mine.madrasaId);
    } catch {
      return empty;
    }
  },
);
