import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // مرحلہ 98 کی درستی — Server Action میں فائل کی حد: پہلے سے طے شدہ
  // 1MB تھی، لوگو 2MB تک کی اجازت ہے، اس لیے 4MB (Vercel کی حد
  // ~4.5MB سے نیچے) — ورنہ بڑی تصویر دروازے پر ہی رک جاتی تھی۔
  experimental: {
    serverActions: {
      bodySizeLimit: "4mb",
    },
    // رفتار والا مرحلہ (2026-12-12) — صفحہ 30 سیکنڈ تک فون کی
    // یادداشت میں رہے: موبائل بیک بٹن اور دوبارہ وہی صفحہ فوراً
    // کھلے گا، سرور کا چکر نہیں لگے گا۔ اندراج محفوظ کرنے پر
    // revalidatePath یادداشت تازہ کر دیتا ہے، اس لیے نیا اندراج
    // فہرست میں فوراً نظر آئے گا۔
    staleTimes: {
      dynamic: 30,
      static: 300,
    },
  },
};

export default nextConfig;
