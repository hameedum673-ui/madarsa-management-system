/**
 * فون پر تصویر چھوٹی کرنا (کلائنٹ) — کمزور نیٹ پر اپلوڈ کے لیے۔
 * زیادہ سے زیادہ 512px، JPEG معیار 0.8 — عام فون تصویر 3–5MB سے
 * کم ہو کر تقریباً 100KB رہ جاتی ہے، اس لیے اپلوڈ جلدی ہو جاتا ہے۔
 * اصل تصویر فون سے باہر نہیں جاتی — چھوٹی کی ہوئی کاپی بھیجی جاتی ہے۔
 */
export async function compressPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("image"));
      image.src = url;
    });
    const maxSide = 512;
    const scale = Math.min(
      1,
      maxSide / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.8),
    );
    if (!blob) throw new Error("compress");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
