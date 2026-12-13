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
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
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
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) throw new Error("تصویر کاٹی نہیں جا سکی۔");
  return new File([blob], "mark.jpg", { type: "image/jpeg" });
}
