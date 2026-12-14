/**
 * مرحلہ 99 — تصویر کا چنا ہوا حصہ کاٹنا (براؤزر میں، canvas سے)
 * react-easy-crop سے ملا ہوا حصہ (pixels) یہاں چوکور تصویر بنتا ہے —
 * کٹی ہوئی فائل چھوٹی ہوتی ہے، کمزور انٹرنیٹ پر بھی جلدی اپلوڈ ہوتی ہے۔
 */

export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

function createImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () => reject(new Error("تصویر کھل نہیں سکی۔")));
    image.src = url;
  });
}

export async function getCroppedImg(
  imageSrc: string,
  pixelCrop: CropArea,
  outputSize = 512,
): Promise<File> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement("canvas");
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تصویر کاٹی نہیں جا سکی۔");
  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    outputSize,
    outputSize,
  );
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) throw new Error("تصویر کاٹی نہیں جا سکی۔");
  return new File([blob], "logo.jpg", { type: "image/jpeg" });
}

/** دستخط/مہر کے لیے — اصل تناسب برقرار رکھ کر کاٹیں */
export async function getCroppedImgRect(
  imageSrc: string,
  pixelCrop: CropArea,
  maxWidth = 800,
): Promise<File> {
  const image = await createImage(imageSrc);
  const scale = Math.min(1, maxWidth / pixelCrop.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(pixelCrop.width * scale);
  canvas.height = Math.round(pixelCrop.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تصویر کاٹی نہیں جا سکی۔");
  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  // کاغذ کا پس منظر خود غائب — صرف سیاہی رہے (14-12-2026)
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  removePaperBackground(imgData.data);
  ctx.putImageData(imgData, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("تصویر کاٹی نہیں جا سکی۔");
  return new File([blob], "mark.png", { type: "image/png" });
}

/**
 * کاغذ کا ہلکا پس منظر شفاف کرنا — دستخط/مہر کے لیے۔
 * جس نقطے کے تینوں رنگ ہلکے ہوں وہ کاغذ ہے، غائب ہو جائے؛
 * سیاہی (کالی، نیلی یا سرخ مہر) کا کم از کم ایک رنگ گہرا ہوتا ہے،
 * وہ رہ جائے اور تھوڑی گہری بھی ہو جائے۔
 */
export function removePaperBackground(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lightest = Math.min(r, g, b);
    // 235 سے ہلکا = کاغذ، 120 سے گہرا = پکی سیاہی، بیچ میں نرم کنارہ
    let alpha = (235 - lightest) / (235 - 120);
    alpha = Math.max(0, Math.min(1, alpha));
    alpha = Math.pow(alpha, 0.8);
    if (alpha <= 0) {
      data[i + 3] = 0;
      continue;
    }
    // سیاہی گہری کریں تاکہ ہلکی لکیر بھی صاف پڑھے
    const deepen = (v: number) =>
      Math.max(0, Math.min(255, Math.round(255 - (255 - v) / Math.max(alpha, 0.35))));
    data[i] = deepen(r);
    data[i + 1] = deepen(g);
    data[i + 2] = deepen(b);
    data[i + 3] = Math.round(alpha * 255);
  }
}
