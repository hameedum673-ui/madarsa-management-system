import Link from "next/link";
import { GROUPS } from "@/data/departments";
import { Icon } from "@/components/icons";
import type { DepartmentGroup } from "@/lib/types";
import { t, type Lang } from "@/i18n/dictionary";

/**
 * شعبہ جات کے گروپ اور ان کے بٹن — منظور شدہ ترتیب جوں کی توں:
 * تعلیمی (10)، مالیاتی (9)، پھر انتظامی (6) اور دیگر (2) ایک ساتھ۔
 * ہر بٹن اپنے شعبے کے الگ صفحے (/departments/…) پر جاتا ہے۔
 */

function GroupSection({
  group,
  isAdmin,
  isOwner,
  deniedModules,
  showReportsHub,
  lang = "ur",
}: {
  group: DepartmentGroup;
  isAdmin: boolean;
  isOwner: boolean;
  deniedModules: string[];
  showReportsHub: boolean;
  lang?: Lang;
}) {
  // مرحلہ 25 — "صارفین اور اکاؤنٹس" بٹن صرف ایڈمن کو نظر آئے؛ عام صارف
  // کو نہ بٹن نظر آئے گا، نہ 404 ملے گا (صفحہ خود بھی ایڈمن کے لیے ہے)۔
  // مرحلہ 50 — "تنخواہیں" بٹن بھی صرف ایڈمن کو نظر آئے (تنخواہ خفیہ ہے)۔
  // مرحلہ 73 — "اختیارات اور اجازتیں" بٹن بھی صرف ایڈمن کو نظر آئے
  // (پہلے غیر ایڈمن کو یہ بٹن نظر آتا تھا، حالانکہ دبانے پر وہ ڈیش
  // بورڈ پر واپس جاتا تھا — بے کار بٹن)۔
  // مرحلہ 26 — بند شعبے کا بٹن بھی نظر نہیں آتا (middleware لنک بھی روکتا ہے)۔
  // ڈیمو 404 کی درستگی — "بیک اپ" اور "مدرسے کا عمومی ریکارڈ" کے صفحے
  // صرف مالک کے لیے ہیں (صفحہ خود مالک نہ ہونے پر 404 دیتا ہے)، اس لیے
  // ان کے بٹن بھی صرف مالک کو نظر آئیں — مہمان/عملے کو نہ بٹن نظر
  // آئے گا، نہ 404 ملے گا (صارفین/اختیارات/تنخواہوں والا ہی اصول)۔
  const modules = group.modules.filter(
    (m) =>
      (isAdmin ||
        (m.id !== "users" &&
          m.id !== "permissions" &&
          m.id !== "salaries")) &&
      (isOwner || (m.id !== "backup" && m.id !== "general")) &&
      (isAdmin || !deniedModules.includes(m.id)),
  );
  // مرحلہ 47 — "طلبہ کا ریکارڈ" اور "نئے داخلے" ایک بٹن میں:
  // دونوں نظر آئیں تو ایک بٹن "داخلے اور طلبہ" دکھائیں؛ صرف ایک نظر
  // آئے تو وہی اکیلا بٹن دکھائیں۔ ڈیٹا (departments.ts) نہیں بدلا —
  // اجازتیں اور پرانے صفحے ویسے ہی رہتے ہیں۔
  const visibleIds = new Set(modules.map((m) => m.id));
  const showCombined =
    group.id === "edu" &&
    visibleIds.has("students") &&
    visibleIds.has("admissions");
  // مرحلہ 57 — "طلبہ کی حاضری" اور "اساتذہ کی حاضری" ایک بٹن میں:
  // دونوں نظر آئیں تو ایک بٹن "حاضری" دکھائیں؛ صرف ایک نظر آئے
  // تو وہی اکیلا بٹن دکھائیں۔
  // حاضری کے تینوں میں سے کم از کم 2 کھلے ہوں تو ایک حب بٹن؛
  // صرف ایک کھلا ہو تو وہی اکیلا بٹن (عملے کی حاضری سمیت)۔
  const attVisible = ["att-students", "att-teachers", "att-staff"].filter(
    (id) => visibleIds.has(id),
  );
  const showAttendanceHub = group.id === "edu" && attVisible.length >= 2;
  const attendanceAnchor = attVisible[0];
  // رپورٹس حب کا بٹن پہلے کھلے رپورٹ ماڈیول کی جگہ آئے — ماہانہ
  // بند ہو مگر سالانہ/مالیاتی/رپورٹس کھلی ہوں تو بٹن غائب نہ ہو۔
  const reportsVisible = ["monthly", "yearly", "fin-reports", "reports"].filter(
    (id) => isAdmin || !deniedModules.includes(id),
  );
  const reportsAnchor = reportsVisible[0];
  // آمدنی بند ہو مگر زکوٰۃ/عشر/عطیات میں سے کوئی کھلا ہو تو آمدنی
  // حب کا بٹن پھر بھی دکھے (حب صفحہ ان میں سے ایک پر بھی کھلتا ہے)۔
  const showIncomeHubTile =
    group.id === "fin" &&
    !visibleIds.has("income") &&
    ["zakat", "ushr", "donations"].some((id) => visibleIds.has(id));
  // مرحلہ 72 — "وظائف" اور "طلبہ کے اخراجات" ایک بٹن میں:
  // دونوں نظر آئیں تو ایک بٹن "وظائف اور طلبہ کے اخراجات" دکھائیں؛
  // صرف ایک نظر آئے تو وہی اکیلا بٹن دکھائیں۔
  const showWelfareHub =
    group.id === "fin" &&
    visibleIds.has("welfare") &&
    visibleIds.has("student-exp");
  // مرحلہ 73 — "صارفین اور اکاؤنٹس" اور "اختیارات اور اجازتیں" ایک بٹن میں:
  // دونوں نظر آئیں تو ایک بٹن "صارفین اور اختیارات" دکھائیں؛
  // صرف ایک نظر آئے تو وہی اکیلا بٹن دکھائیں۔ (دونوں ایڈمن کے لیے ہیں،
  // اس لیے غیر ایڈمن کو یہ بٹن کبھی نہیں دکھے گا۔)
  const showUsersHub =
    group.id === "admin" &&
    visibleIds.has("users") &&
    visibleIds.has("permissions");
  // مرحلہ 78 — "داخلے اور طلبہ" اور "شناختی کارڈ" ایک بٹن میں:
  // (طلبہ یا داخلے) اور شناختی کارڈ دونوں نظر آئیں تو ایک بٹن
  // "طلبہ کے داخلے اور ریکارڈ" دکھائیں؛ صرف ایک نظر آئے تو وہی
  // اکیلا بٹن دکھائیں۔
  const showStudentsIdcardsHub =
    group.id === "edu" &&
    (visibleIds.has("students") || visibleIds.has("admissions")) &&
    visibleIds.has("idcards");
  return (
    <section className="group" aria-label={group.title}>
      <div className="g-head">
        <span className="g-ic">
          <Icon name={group.icon} />
        </span>
        <h2>{group.title}</h2>
      </div>
      <div className={`tiles ${group.layout}`}>
        {showIncomeHubTile ? (
          <Link href="/departments/income" className="tile">
            <span className="tic">
              <Icon name="income" />
            </span>
            <span className="tlabel">{t(lang, "module.income")}</span>
            <span className="chev">
              <Icon name="chev" />
            </span>
          </Link>
        ) : null}
        {modules.map((m) => {
          if (showCombined && m.id === "admissions") return null;
          if (
            showAttendanceHub &&
            attVisible.includes(m.id) &&
            m.id !== attendanceAnchor
          )
            return null;
          if (showWelfareHub && m.id === "student-exp") return null;
          if (showUsersHub && m.id === "permissions") return null;
          if (showStudentsIdcardsHub && m.id === "idcards") return null;
          // مرحلہ 48 — زکوٰۃ، عشر اور صدقات کے بٹن ڈیش بورڈ پر نہیں
          // دکھائے جاتے — وہ "آمدنی کا ریکارڈ" حب کے اندر ہیں۔
          if (
            group.id === "fin" &&
            (m.id === "zakat" || m.id === "ushr" || m.id === "donations")
          )
            return null;
          // مرحلہ 56 — رپورٹس کے 4 بٹن ایک میں: حب ہو تو سالانہ اور
          // مالیاتی رپورٹس کے بٹن چھپائیں؛ انتظامی گروپ میں
          // "رپورٹس" کا بٹن بھی چھپائیں۔
          if (
            showReportsHub &&
            reportsVisible.includes(m.id) &&
            m.id !== reportsAnchor
          )
            return null;
          const isReportsHubTile = showReportsHub && m.id === reportsAnchor;
          const isAttendanceHubTile =
            showAttendanceHub && group.id === "edu" && m.id === attendanceAnchor;
          const isWelfareHubTile =
            showWelfareHub && group.id === "fin" && m.id === "welfare";
          const isUsersHubTile =
            showUsersHub && group.id === "admin" && m.id === "users";
          // مرحلہ 78 — حب کا بٹن: طلبہ والا بٹن، ورنہ (طلبہ بند ہو
          // تو) داخلے والا بٹن حب کا بٹن بنتا ہے۔
          const isStudentsIdcardsHubTile =
            showStudentsIdcardsHub &&
            group.id === "edu" &&
            (m.id === "students" ||
              (m.id === "admissions" && !visibleIds.has("students")));
          const href = isStudentsIdcardsHubTile
            ? "/departments/students-idcards"
            : isReportsHubTile
            ? "/departments/reports-hub"
            : isAttendanceHubTile
              ? "/departments/attendance"
              : isWelfareHubTile
                ? "/departments/welfare-expenses"
                : isUsersHubTile
                  ? "/departments/users-permissions"
                  : showCombined && m.id === "students"
                    ? "/departments/admissions-students"
                    : `/departments/${m.id}`;
          const label = isStudentsIdcardsHubTile
            ? t(lang, "hub.students_idcards")
            : isReportsHubTile
            ? t(lang, "hub.reports")
            : isAttendanceHubTile
              ? t(lang, "hub.attendance")
              : isWelfareHubTile
                ? t(lang, "hub.welfare")
                : isUsersHubTile
                  ? t(lang, "hub.users")
                  : showCombined && m.id === "students"
                    ? t(lang, "hub.admissions_students")
                    : m.label;
          const icon = isReportsHubTile ? "report" : m.icon;
          return (
            <Link key={m.id} href={href} className="tile">
              <span className="tic">
                <Icon name={icon} />
              </span>
              <span className="tlabel">{label}</span>
              <span className="chev">
                <Icon name="chev" />
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export default function DepartmentGroups({
  isAdmin = false,
  isOwner = false,
  deniedModules = [],
  lang = "ur",
}: {
  isAdmin?: boolean;
  isOwner?: boolean;
  deniedModules?: string[];
  lang?: Lang;
} = {}) {
  // مرحلہ 102 — گروپوں اور بٹنوں کے نام چنی ہوئی زبان میں (اصل ڈیٹا
  // نہیں بدلتا — صرف دکھانے کے لیے ترجمہ کیا جاتا ہے)۔
  const groups: DepartmentGroup[] = GROUPS.map((g) => ({
    ...g,
    title: t(lang, `group.${g.id}`),
    modules: g.modules.map((m) => ({
      ...m,
      label: t(lang, `module.${m.id}`),
      desc: t(lang, `module.${m.id}.desc`),
    })),
  }));
  const [edu, fin, admin, other] = groups;
  // مرحلہ 56 — رپورٹس کے 4 بٹن ایک میں: چاروں میں سے کم از کم 2
  // کی اجازت ہو تو حب کا بٹن دکھائیں؛ صرف ایک کی اجازت ہو تو وہی
  // اکیلا بٹن دکھے (حب نہیں)۔
  const isVisible = (id: string) =>
    (isAdmin || (id !== "users" && id !== "salaries")) &&
    (isAdmin || !deniedModules.includes(id));
  const showReportsHub =
    ["monthly", "yearly", "fin-reports", "reports"].filter(isVisible)
      .length >= 2;
  return (
    <>
      <GroupSection group={edu} isAdmin={isAdmin} isOwner={isOwner} deniedModules={deniedModules} showReportsHub={showReportsHub} lang={lang} />
      <GroupSection group={fin} isAdmin={isAdmin} isOwner={isOwner} deniedModules={deniedModules} showReportsHub={showReportsHub} lang={lang} />
      <div className="split">
        <div>
          <GroupSection group={admin} isAdmin={isAdmin} isOwner={isOwner} deniedModules={deniedModules} showReportsHub={showReportsHub} lang={lang} />
        </div>
        <div>
          <GroupSection group={other} isAdmin={isAdmin} isOwner={isOwner} deniedModules={deniedModules} showReportsHub={showReportsHub} lang={lang} />
        </div>
      </div>
    </>
  );
}
