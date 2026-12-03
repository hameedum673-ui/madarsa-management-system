/**
 * تصویر — سرور مددگار (طلبہ: نجی بکٹ student-photos؛ اساتذہ: نجی بکٹ teacher-photos)
 * تصویر اختیاری ہے: نہ ہو تو ریکارڈ ویسے ہی بنتا ہے۔
 * فائل کا راستہ اپنے مدرسے کی id سے شروع ہوتا ہے
 * (<madrasa_id>/<بےترتیب نام>.jpg)، اس لیے دوسرے مدرسے کی
 * فائل نہیں کھل سکتی (Storage پالیسیاں migration 067 طلبہ، 068 اساتذہ میں ہیں)۔
 * غلطیاں کوڈ کے طور پر لوٹتی ہیں ("type" / "size" / "upload" /
 * "sql") — ترجمہ کال کرنے والا کرتا ہے۔
 */
import { createClient } from "@/lib/supabase/server";

export const STUDENT_PHOTOS_BUCKET = "student-photos";
export const TEACHER_PHOTOS_BUCKET = "teacher-photos";
/** سرور پر آخری حد — کلائنٹ تصویر پہلے ہی چھوٹی کر دیتا ہے */
export const PHOTO_MAX_BYTES = 1_000_000;

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export interface PhotoFileLike {
  type: string;
  size: number;
}

/** فائل کی جانچ (خالص منطق — جانچ کے لیے الگ رکھی ہے) */
export function validatePhotoFile(
  file: PhotoFileLike | null | undefined,
): "type" | "size" | null {
  if (!file || file.size === 0) return null;
  if (!ALLOWED_TYPES.includes(file.type)) return "type";
  if (file.size > PHOTO_MAX_BYTES) return "size";
  return null;
}

function photoExtension(type: string): string {
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  return "jpg";
}

/** تصویر اپلوڈ کریں — کامیابی پر راستہ، ناکامی پر غلطی کا کوڈ */
export async function uploadPhoto(
  supabase: ServerClient,
  bucket: string,
  madrasaId: string,
  file: File,
): Promise<{ path: string } | { error: "type" | "size" | "upload" | "sql" }> {
  const problem = validatePhotoFile(file);
  if (problem) return { error: problem };
  const path = `${madrasaId}/${crypto.randomUUID()}.${photoExtension(file.type)}`;
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) {
    if (error.message.includes("Bucket not found")) return { error: "sql" };
    return { error: "upload" };
  }
  return { path };
}

/** طالب علم کی تصویر اپلوڈ کریں */
export async function uploadStudentPhoto(
  supabase: ServerClient,
  madrasaId: string,
  file: File,
): Promise<{ path: string } | { error: "type" | "size" | "upload" | "sql" }> {
  return uploadPhoto(supabase, STUDENT_PHOTOS_BUCKET, madrasaId, file);
}

/** استاد کی تصویر اپلوڈ کریں */
export async function uploadTeacherPhoto(
  supabase: ServerClient,
  madrasaId: string,
  file: File,
): Promise<{ path: string } | { error: "type" | "size" | "upload" | "sql" }> {
  return uploadPhoto(supabase, TEACHER_PHOTOS_BUCKET, madrasaId, file);
}

/** تصویر دیکھنے کا دستخط شدہ لنک (1 گھنٹہ) — نہ ہو تو null */
export async function getPhotoUrl(
  supabase: ServerClient,
  bucket: string,
  photoPath: string | null | undefined,
): Promise<string | null> {
  if (!photoPath) return null;
  try {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(photoPath, 3600);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

/** طالب علم کی تصویر کا لنک */
export async function getStudentPhotoUrl(
  supabase: ServerClient,
  photoPath: string | null | undefined,
): Promise<string | null> {
  return getPhotoUrl(supabase, STUDENT_PHOTOS_BUCKET, photoPath);
}

/** استاد کی تصویر کا لنک */
export async function getTeacherPhotoUrl(
  supabase: ServerClient,
  photoPath: string | null | undefined,
): Promise<string | null> {
  return getPhotoUrl(supabase, TEACHER_PHOTOS_BUCKET, photoPath);
}

/** پرانی تصویر ہٹائیں — ناکام ہو تو کچھ نہیں ہوتا (کچرا بکٹ میں رہ جائے گا) */
export async function removePhoto(
  supabase: ServerClient,
  bucket: string,
  photoPath: string | null | undefined,
): Promise<void> {
  if (!photoPath) return;
  try {
    await supabase.storage.from(bucket).remove([photoPath]);
  } catch {
    /* پرانی فائل رہ جائے تو کوئی حرج نہیں */
  }
}

/** طالب علم کی پرانی تصویر ہٹائیں */
export async function removeStudentPhoto(
  supabase: ServerClient,
  photoPath: string | null | undefined,
): Promise<void> {
  return removePhoto(supabase, STUDENT_PHOTOS_BUCKET, photoPath);
}

/** استاد کی پرانی تصویر ہٹائیں */
export async function removeTeacherPhoto(
  supabase: ServerClient,
  photoPath: string | null | undefined,
): Promise<void> {
  return removePhoto(supabase, TEACHER_PHOTOS_BUCKET, photoPath);
}
