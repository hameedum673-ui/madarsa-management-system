import TopBar from "@/components/TopBar";
import StatsRow from "@/components/StatsRow";
import DepartmentGroups from "@/components/DepartmentGroups";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/fetchAll";
import { getMyAllowedSections } from "@/lib/permissions";
import {
  getMyMadrasa,
  SECTION_IDS,
  type SectionId,
} from "@/lib/students";
import { isMadrasaOwner } from "@/lib/approval";
import { todayInKarachi } from "@/lib/attendance";
import { getMyLanguage } from "@/lib/language";
import { getMyTheme } from "@/lib/theme";
import { numLocale, t } from "@/i18n/dictionary";
import { localeNumber } from "@/lib/urduFormat";

/** مین ڈیش بورڈ — منظور شدہ ڈیزائن جوں کا توں */
export default async function DashboardPage() {
  // مرحلہ 91 — سوالات ایک ساتھ: پہلے وہ 2 چیزیں جن پر باقی سب منحصر
  // ہے (اجازت والے شعبے + اپنی شناخت — دونوں ایک ساتھ)، پھر باقی سارے
  // سوال ایک ہی وقت میں (Promise.all)۔ پہلے ہر سوال ایک کے بعد ایک
  // پوچھا جاتا تھا — اسی لیے ڈیش بورڈ کھلنے میں 10 سے 15 سیکنڈ لگتے تھے۔
  // حساب، فلٹر اور غلطی پر طے شدہ جواب — سب ویسے ہی ہیں جیسے پہلے تھے۔
  const supabase = await createClient();
  // مرحلہ 54 — اجازت والے شعبے (بنین / بنات)
  const [allowedSections, mine] = await Promise.all([
    getMyAllowedSections(supabase).catch(
      () => new Set(SECTION_IDS) as Set<SectionId>,
    ),
    getMyMadrasa(supabase).catch(() => null),
  ]);
  const today = todayInKarachi();
  // مرحلہ 102 — صارف کی زبان (کوکی، پھر پروفائل، پھر اردو) — باقی
  // سوالوں کے ساتھ ایک ہی وقت میں
  const langP = getMyLanguage().catch(() => "ur" as const);
  // تھیم 3 — دن/رات (کوکی؛ زبان کی طرح باقی سوالوں کے ساتھ ایک ہی وقت میں)
  const themeP = getMyTheme().catch(() => "light" as const);
  const sectionEq =
    allowedSections.size < 2
      ? ([...allowedSections][0] ?? "__none__")
      : null;

  // --- ہر سوال اپنی کوشش میں: ناکام ہو تو طے شدہ جواب، باقی نہیں رکتے ---
  // مرحلہ 97 — گنتیاں ایک سوال میں (get_dashboard_counts)۔ پرانے 9 سوال
  // حفاظتی جال کے طور پر legacyCounts میں باقی ہیں — RPC نہ چلے
  // (migration 050 ابھی نہیں چلی) تو وہی چلیں گے، عدد بالکل ویسے ہی رہیں گے۔
  const countsP = (async (): Promise<{
    students: { total: number; banin: number; banat: number };
    teachers: { total: number; banin: number; banat: number };
    classes: { total: number; banin: number; banat: number };
  } | null> => {
    try {
      const { data, error } = await supabase.rpc("get_dashboard_counts");
      if (error || !data || typeof data !== "object") return null;
      return data as {
        students: { total: number; banin: number; banat: number };
        teachers: { total: number; banin: number; banat: number };
        classes: { total: number; banin: number; banat: number };
      };
    } catch {
      return null;
    }
  })();

  const legacyCounts = async (): Promise<{
    totalStudents: number;
    totalTeachers: number;
    classesCountRaw: number;
    studentsBaninRaw: number;
    studentsBanatRaw: number;
    teachersBaninRaw: number;
    teachersBanatRaw: number;
    classesBaninRaw: number;
    classesBanatRaw: number;
  }> => {
    const countActive = async (
      table: "students" | "teachers" | "classes",
      section?: string,
    ) => {
      try {
        let q = supabase
          .from(table)
          .select("id", { count: "exact", head: true })
          .eq("status", "active");
        if (section) q = q.eq("section", section);
        const { count } = await q;
        return count ?? 0;
      } catch {
        return 0;
      }
    };
    const countActiveSection = async (
      table: "students" | "teachers" | "classes",
    ) => {
      try {
        let q = supabase
          .from(table)
          .select("id", { count: "exact", head: true })
          .eq("status", "active");
        if (sectionEq) q = q.eq("section", sectionEq);
        const { count } = await q;
        return count ?? 0;
      } catch {
        return 0;
      }
    };
    const [
      totalStudents,
      totalTeachers,
      classesCountRaw,
      studentsBaninRaw,
      studentsBanatRaw,
      teachersBaninRaw,
      teachersBanatRaw,
      classesBaninRaw,
      classesBanatRaw,
    ] = await Promise.all([
      countActiveSection("students"),
      countActiveSection("teachers"),
      countActiveSection("classes"),
      countActive("students", "banin"),
      countActive("students", "banat"),
      countActive("teachers", "banin"),
      countActive("teachers", "banat"),
      countActive("classes", "banin"),
      countActive("classes", "banat"),
    ]);
    return {
      totalStudents,
      totalTeachers,
      classesCountRaw,
      studentsBaninRaw,
      studentsBanatRaw,
      teachersBaninRaw,
      teachersBanatRaw,
      classesBaninRaw,
      classesBanatRaw,
    };
  };

  // آج کی حاضری — پاکستان کی تاریخ کے حساب سے
  // (مرحلہ 54 — محدود صارف کو صرف اجازت والے شعبے کی حاضری دکھے)
  const attendanceP = (async (): Promise<{
    present: number;
    marked: number;
  } | null> => {
    try {
      if (allowedSections.size === 0) {
        return { present: 0, marked: 0 };
      }
      if (allowedSections.size < 2) {
        // رفتار: صرف بنین کی اجازت ہو تو گنتی والے سوال کافی ہیں —
        // شعبہ خالی والی قطار بنات مانی جاتی ہے، اس لیے بنین کی گنتی
        // میں وہ شامل نہیں ہوتیں، بالکل پرانے حساب کی طرح۔ سوال ناکام
        // ہو تو نیچے پرانا رستہ قطاریں پڑھ کر گن لے گا۔
        if (allowedSections.has("banin")) {
          const [presentRes, markedRes] = await Promise.all([
            supabase
              .from("student_attendance")
              .select("id, students!inner(section)", {
                count: "exact",
                head: true,
              })
              .eq("date", today)
              .eq("status", "present")
              .eq("students.section", "banin"),
            supabase
              .from("student_attendance")
              .select("id, students!inner(section)", {
                count: "exact",
                head: true,
              })
              .eq("date", today)
              .eq("students.section", "banin"),
          ]);
          if (!presentRes.error && !markedRes.error) {
            return {
              present: presentRes.count ?? 0,
              marked: markedRes.count ?? 0,
            };
          }
        }
        // محدود صارف — آج کی حاضری کی قطاریں پڑھ کر شعبے کے حساب سے گنیں
        const { data: attRows } = await fetchAllRows(() =>
          supabase
            .from("student_attendance")
            .select("status, students(section)")
            .eq("date", today),
        );
        const allowedRows = (
          (attRows ?? []) as unknown as {
            status: string;
            students: { section: string } | null;
          }[]
        ).filter((r) =>
          allowedSections.has((r.students?.section ?? "banat") as SectionId),
        );
        return {
          present: allowedRows.filter((r) => r.status === "present").length,
          marked: allowedRows.length,
        };
      }
      const [presentRes, markedRes] = await Promise.all([
        supabase
          .from("student_attendance")
          .select("id", { count: "exact", head: true })
          .eq("date", today)
          .eq("status", "present"),
        supabase
          .from("student_attendance")
          .select("id", { count: "exact", head: true })
          .eq("date", today),
      ]);
      return {
        present: presentRes.count ?? 0,
        marked: markedRes.count ?? 0,
      };
    } catch {
      return null;
    }
  })();

  // مرحلہ 24/25/26/32/67/80/84 — نام، پتہ، صارف، بند شعبے، اطلاعات، بیک اپ
  const madrasaNameP = (async (): Promise<string | null> => {
    if (!mine) return null;
    try {
      const { data: madrasa } = await supabase
        .from("madrasas")
        .select("name")
        .eq("id", mine.madrasaId)
        .single();
      return (madrasa?.name as string | undefined) ?? null;
    } catch {
      return null;
    }
  })();

  // رفتار: پتہ، لوگو اور ہجری درستگی ایک ہی سوال میں (پہلے اسی میز
  // سے تین الگ سوال پوچھے جاتے تھے)۔ کوئی خانہ نہ بنا ہو (پرانی
  // migration) تو صرف پتے والا پرانا سوال چلے گا — جواب وہی رہے گا۔
  const madrasaProfileP = (async (): Promise<{
    address: string | null;
    logoUrl: string | null;
    hijriOffset: number;
  }> => {
    const empty = { address: null, logoUrl: null, hijriOffset: 0 };
    if (!mine) return empty;
    try {
      const { data: profile, error } = await supabase
        .from("madrasa_profile")
        .select("address, logo_url, hijri_offset")
        .eq("madrasa_id", mine.madrasaId)
        .maybeSingle();
      if (error) {
        const { data: addrOnly } = await supabase
          .from("madrasa_profile")
          .select("address")
          .eq("madrasa_id", mine.madrasaId)
          .maybeSingle();
        return {
          ...empty,
          address: (addrOnly?.address as string | undefined) ?? null,
        };
      }
      if (!profile) return empty;
      const v = profile.hijri_offset as number | null;
      return {
        address: (profile.address as string | undefined) ?? null,
        logoUrl: (profile.logo_url as string | undefined) ?? null,
        hijriOffset: v === -1 || v === 1 ? v : 0,
      };
    } catch {
      return empty;
    }
  })();

  const myProfileP = (async (): Promise<{
    name: string | null;
    role: string | null;
    guest_expires_at: string | null;
  } | null> => {
    if (!mine) return null;
    try {
      const { data: myProfile } = await supabase
        .from("profiles")
        .select("name, role, guest_expires_at")
        .eq("id", mine.userId)
        .single();
      if (!myProfile) return null;
      return {
        name: (myProfile.name as string | undefined) ?? null,
        role: (myProfile.role as string | undefined) ?? null,
        guest_expires_at:
          (myProfile.guest_expires_at as string | undefined) ?? null,
      };
    } catch {
      return null;
    }
  })();

  // حصہ 4 کی درستگی — مالک کی جانچ (Migration 043 نہ چلی ہو تو false)
  const isOwnerP = (async () => {
    if (!mine) return false;
    try {
      return await isMadrasaOwner(supabase);
    } catch {
      return false;
    }
  })();

  // مرحلہ 80/84 — بیک اپ کی یاددہانی (دستی + خودکار — دونوں میں سے تازہ)
  const backupP = (async (): Promise<{
    manualAt: string | null;
    autoAt: string | null;
  }> => {
    if (!mine) return { manualAt: null, autoAt: null };
    try {
      const [manualRes, autoRes] = await Promise.all([
        supabase
          .from("backup_log")
          .select("downloaded_at")
          .order("downloaded_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.storage.from("backups").list(mine.madrasaId, {
          limit: 1,
          sortBy: { column: "name", order: "desc" },
        }),
      ]);
      const manualAt =
        (manualRes.data?.downloaded_at as string | undefined) ?? null;
      let autoAt: string | null = null;
      const latestAutoName = (autoRes.data ?? [])[0]?.name as
        | string
        | undefined;
      const autoMatch = latestAutoName
        ? /^auto-(\d{4})-(\d{2})-(\d{2})\.json$/.exec(latestAutoName)
        : null;
      if (autoMatch) {
        autoAt = `${autoMatch[1]}-${autoMatch[2]}-${autoMatch[3]}T00:00:00Z`;
      }
      return { manualAt, autoAt };
    } catch {
      return { manualAt: null, autoAt: null };
    }
  })();

  // بند شعبے — صرف عام صارف کے لیے (ایڈمن کو سب کچھ نظر آتا ہے؛
  // ایڈمن کے لیے پوچھنا بھی اس کے اپنے بند شعبے نہیں دیتا، اس لیے
  // جواب بعد میں پھینک دیا جاتا ہے)
  const deniedP = (async (): Promise<string[]> => {
    if (!mine) return [];
    try {
      const { data: permRows } = await supabase
        .from("user_permissions")
        .select("module, allowed");
      const rows = (permRows ?? []) as {
        module: string;
        allowed: boolean;
      }[];
      const denied = rows.filter((r) => !r.allowed).map((r) => r.module);
      // att-staff کی اپنی قطار نہ ہو تو att-teachers بند ہونے پر یہ بھی بند
      if (
        !rows.some((r) => r.module === "att-staff") &&
        denied.includes("att-teachers")
      )
        denied.push("att-staff");
      return denied;
    } catch {
      return [];
    }
  })();

  // مرحلہ 32 — گھنٹی کے لیے تازہ فعال اطلاعات (زیادہ سے زیادہ 5)
  // رفتار: فہرست اور کل گنتی ایک ہی سوال میں (count: "exact")
  const noticesP = (async (): Promise<{
    rows: { id: string; title: string; kind: string; notice_date: string }[];
    count: number;
  }> => {
    if (!mine) return { rows: [], count: 0 };
    try {
      const { data: noticeRows, count } = await supabase
        .from("notices")
        .select("id, title, kind, notice_date", { count: "exact" })
        .eq("status", "active")
        .order("notice_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(5);
      return {
        rows: ((noticeRows ?? []) as {
          id: string;
          title: string;
          kind: string;
          notice_date: string;
        }[]).map((n) => ({
          id: n.id,
          title: n.title,
          kind: n.kind,
          notice_date: n.notice_date,
        })),
        count: count ?? 0,
      };
    } catch {
      return { rows: [], count: 0 };
    }
  })();

  // --- سب سوال ایک ساتھ پوچھے جاتے ہیں، جواب یہاں ملتا ہے ---
  const [
    lang,
    theme,
    counts,
    attendanceRaw,
    madrasaName,
    madrasaProfile,
    myProfile,
    isOwner,
    backupDates,
    deniedRows,
    notices,
  ] = await Promise.all([
    langP,
    themeP,
    countsP,
    attendanceP,
    madrasaNameP,
    madrasaProfileP,
    myProfileP,
    isOwnerP,
    backupP,
    deniedP,
    noticesP,
  ]);
  const madrasaAddress = madrasaProfile.address;
  const madrasaLogoUrl = madrasaProfile.logoUrl;
  const hijriOffset = madrasaProfile.hijriOffset;
  const recentNotices = notices.rows;
  const activeNoticesCount = notices.count;

  // مرحلہ 97 — گنتیاں: RPC سے ملیں تو وہی، ورنہ پرانا رستہ (9 سوال)۔
  // دونوں کا جواب ایک جیسا ہے — عدد بالکل ویسے ہی رہیں گے۔
  let totalStudents = 0;
  let totalTeachers = 0;
  let classesCountRaw = 0;
  let studentsBaninRaw = 0;
  let studentsBanatRaw = 0;
  let teachersBaninRaw = 0;
  let teachersBanatRaw = 0;
  let classesBaninRaw = 0;
  let classesBanatRaw = 0;
  if (counts) {
    totalStudents = counts.students.total;
    totalTeachers = counts.teachers.total;
    classesCountRaw = counts.classes.total;
    studentsBaninRaw = counts.students.banin;
    studentsBanatRaw = counts.students.banat;
    teachersBaninRaw = counts.teachers.banin;
    teachersBanatRaw = counts.teachers.banat;
    classesBaninRaw = counts.classes.banin;
    classesBanatRaw = counts.classes.banat;
  } else {
    const legacy = await legacyCounts();
    totalStudents = legacy.totalStudents;
    totalTeachers = legacy.totalTeachers;
    classesCountRaw = legacy.classesCountRaw;
    studentsBaninRaw = legacy.studentsBaninRaw;
    studentsBanatRaw = legacy.studentsBanatRaw;
    teachersBaninRaw = legacy.teachersBaninRaw;
    teachersBanatRaw = legacy.teachersBanatRaw;
    classesBaninRaw = legacy.classesBaninRaw;
    classesBanatRaw = legacy.classesBanatRaw;
  }

  const studentsBanin = allowedSections.has("banin") ? studentsBaninRaw : 0;
  const studentsBanat = allowedSections.has("banat") ? studentsBanatRaw : 0;
  const teachersBanin = allowedSections.has("banin") ? teachersBaninRaw : 0;
  const teachersBanat = allowedSections.has("banat") ? teachersBanatRaw : 0;
  const classesBanin = allowedSections.has("banin") ? classesBaninRaw : 0;
  const classesBanat = allowedSections.has("banat") ? classesBanatRaw : 0;

  // شعبہ محدود ہو تو کل گنتی بھی صرف اجازت والے شعبے کی ہو
  // (RPC کل دونوں شعبوں کا دیتا ہے؛ پرانا رستہ پہلے ہی محدود تھا)
  if (allowedSections.size < 2) {
    totalStudents = studentsBanin + studentsBanat;
    totalTeachers = teachersBanin + teachersBanat;
    classesCountRaw = classesBanin + classesBanat;
  }

  const attendanceToday: {
    present: number;
    total: number;
    marked: number;
  } | null = attendanceRaw
    ? {
        present: attendanceRaw.present,
        total: totalStudents,
        marked: attendanceRaw.marked,
      }
    : null;

  // مرحلہ 25/67 — صارف کا نام/کردار، مہمان کا باقی وقت
  const userName = myProfile?.name ?? null;
  const userRole = myProfile?.role
    ? t(lang, `role.${myProfile.role}`)
    : null;
  const isAdmin = myProfile?.role === "super_admin";
  let guestRemainingText: string | null = null;
  if (myProfile?.guest_expires_at) {
    const ms =
      new Date(myProfile.guest_expires_at).getTime() - Date.now();
    if (ms > 0) {
      const mins = Math.floor(ms / 60000);
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      // مرحلہ 102 — باقی وقت چنی ہوئی زبان میں
      const timeText =
        h > 0
          ? `${localeNumber(h, numLocale(lang))} ${t(lang, "common.hour")} ${localeNumber(m, numLocale(lang))} ${t(lang, "common.minute")}`
          : `${localeNumber(m, numLocale(lang))} ${t(lang, "common.minute")}`;
      guestRemainingText = t(lang, "topbar.guest_banner", {
        time: timeText,
      });
    }
  }

  // مرحلہ 80/84 — بیک اپ کی یاددہانی (مہمان کو نہیں — اس کا ڈیٹا نمونہ
  // ہے؛ حصہ 4 — صرف مالک کو، عملے کو بیک اپ کا لنک دکھانا ہی نہیں)
  let backupReminderText: string | null = null;
  if (!myProfile?.guest_expires_at && (isAdmin || isOwner)) {
    const lastAt =
      [backupDates.manualAt, backupDates.autoAt]
        .filter((d): d is string => d !== null)
        .sort()
        .pop() ?? null;
    if (!lastAt) {
      backupReminderText = t(lang, "topbar.backup_none");
    } else {
      const days = Math.floor(
        (Date.now() - new Date(lastAt).getTime()) / (24 * 60 * 60 * 1000),
      );
      if (days > 30) {
        backupReminderText = t(lang, "topbar.backup_old", {
          days: localeNumber(days, numLocale(lang)),
        });
      }
    }
  }

  // بند شعبے — صرف عام صارف کے لیے
  const deniedModules: string[] = isAdmin ? [] : deniedRows;

  return (
    <>
      <TopBar
        madrasaName={madrasaName}
        madrasaAddress={madrasaAddress}
        madrasaLogoUrl={madrasaLogoUrl}
        hijriOffset={hijriOffset}
        isAdmin={isAdmin || isOwner}
        userName={userName}
        userRole={userRole}
        notices={recentNotices}
        noticesCount={activeNoticesCount}
        lang={lang}
        theme={theme}
      />
      {guestRemainingText ? (
        <p className="guest-banner">{guestRemainingText}</p>
      ) : null}
      {backupReminderText ? (
        <p className="backup-banner">
          {backupReminderText}{" "}
          <a href="/departments/backup">{t(lang, "topbar.backup_open")}</a>
        </p>
      ) : null}
      {/* چاروں اعداد ہر منظور شدہ صارف کو دکھیں — صرف گنتی ہے،
          ماڈیول بند ہونے سے کارڈ غائب نہیں ہوگا (16-12-2026) */}
      <StatsRow
        studentsCount={totalStudents}
        teachersCount={totalTeachers}
        classesCount={classesCountRaw}
        studentsBanin={studentsBanin}
        studentsBanat={studentsBanat}
        teachersBanin={teachersBanin}
        teachersBanat={teachersBanat}
        classesBanin={classesBanin}
        classesBanat={classesBanat}
        attendanceToday={attendanceToday}
        lang={lang}
      />
      {/* حصہ 4 کی درستگی — مالک کو بھی صارفین/تنخواہوں کے بٹن دکھیں */}
      <DepartmentGroups
        isAdmin={isAdmin || isOwner}
        isOwner={isOwner}
        deniedModules={deniedModules}
        lang={lang}
      />
      <footer className="foot">
        {madrasaName ? (
          <>
            {madrasaName}
            {madrasaAddress ? <> — {madrasaAddress}</> : null}
          </>
        ) : (
          <>{t(lang, "app.name")}</>
        )}
      </footer>
    </>
  );
}
