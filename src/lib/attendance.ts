import { karachiParts } from "./urduFormat";
/**
 * مرحلہ 6 — طلبہ کی حاضری کی اقسام اور مددگار
 * تاریخ ہمیشہ پاکستان (Asia/Karachi) کے حساب سے لی جاتی ہے،
 * کیونکہ سرور کا وقت UTC ہو سکتا ہے اور حاضری "آج" پاکستان کا دن ہے۔
 */
export type AttendanceStatus = "present" | "absent" | "leave" | "sick";

export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  "present",
  "absent",
  "leave",
  "sick",
];

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  present: "حاضر",
  absent: "غیر حاضر",
  leave: "رخصت",
  sick: "مریض",
};

export interface AttendanceRecord {
  id: string;
  madrasa_id: string;
  student_id: string;
  date: string;
  status: AttendanceStatus;
  marked_by: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

/** آج کی تاریخ (YYYY-MM-DD) — پاکستان کے وقت کے مطابق */
export function todayInKarachi(): string {
  const p = karachiParts(new Date());
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** تاریخ درست ہے اور آج سے آگے نہیں؟ */
export function isValidPastOrTodayDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00");
  if (Number.isNaN(d.getTime())) return false;
  return value <= todayInKarachi();
}

/**
 * درجہ وار حاضری کی رپورٹ (مرحلہ — مہتمم کے لیے)
 * ہر جماعت: حاضر/غیر حاضر/رخصت/بیمار/باقی کی گنتی + ناموں کی فہرستیں۔
 * طلبہ نام کے حساب سے ترتیب میں آتے ہیں (سوال نام کے حساب سے کرتا ہے)،
 * اس لیے ہر فہرست بھی اسی ترتیب میں رہتی ہے۔ جماعتیں نام کے حساب سے۔
 * خالص فعل — ڈیٹا بیس نہیں چھوتا، اس لیے الگ سے جانچا جا سکتا ہے۔
 */
export interface ReportStudent {
  id: string;
  name: string;
  father_name: string;
  class_name: string | null;
}

export interface ClassAttendanceGroup {
  className: string;
  present: ReportStudent[];
  absent: ReportStudent[];
  leave: ReportStudent[];
  sick: ReportStudent[];
  unmarked: ReportStudent[];
  total: number;
}

export interface ClassAttendanceReport {
  groups: ClassAttendanceGroup[];
  present: number;
  absent: number;
  leave: number;
  sick: number;
  unmarked: number;
  total: number;
}

export function buildClassAttendanceReport(
  students: ReportStudent[],
  existing: Record<string, AttendanceStatus>,
  noClassLabel: string,
): ClassAttendanceReport {
  const report: ClassAttendanceReport = {
    groups: [],
    present: 0,
    absent: 0,
    leave: 0,
    sick: 0,
    unmarked: 0,
    total: 0,
  };
  const byClass = new Map<string, ClassAttendanceGroup>();
  for (const s of students) {
    const key = (s.class_name ?? "").trim() || noClassLabel;
    let g = byClass.get(key);
    if (!g) {
      g = {
        className: key,
        present: [],
        absent: [],
        leave: [],
        sick: [],
        unmarked: [],
        total: 0,
      };
      byClass.set(key, g);
    }
    const status = existing[s.id];
    if (status === "present") {
      g.present.push(s);
      report.present++;
    } else if (status === "absent") {
      g.absent.push(s);
      report.absent++;
    } else if (status === "leave") {
      g.leave.push(s);
      report.leave++;
    } else if (status === "sick") {
      g.sick.push(s);
      report.sick++;
    } else {
      g.unmarked.push(s);
      report.unmarked++;
    }
    g.total++;
    report.total++;
  }
  report.groups = [...byClass.values()].sort((a, b) =>
    a.className.localeCompare(b.className, "ur"),
  );
  return report;
}

/**
 * استاد کی حاضری کی تاریخ (مرحلہ — استاد کی تفصیل پر)
 * مہینے کے حساب سے گروپ (نیا مہینہ پہلے) + کل خلاصہ + حاضری کی فیصد۔
 * پرانی "late" حالت اگر کہیں رہ گئی ہو تو گنی نہیں جاتی (مرحلہ 110
 * میں پرانی late قطاریں present میں بدل دی گئی تھیں)۔
 * خالص فعل — ڈیٹا بیس نہیں چھوتا، اس لیے الگ سے جانچا جا سکتا ہے۔
 */
export interface TeacherAttendanceMonth {
  month: string; // YYYY-MM
  present: number;
  absent: number;
  leave: number;
  sick: number;
  total: number;
}

export interface AttendanceDayTime {
  date: string;
  status: AttendanceStatus;
  check_in: string | null;
  check_out: string | null;
}

export interface TeacherAttendanceHistory {
  months: TeacherAttendanceMonth[];
  /** حالیہ دن (نیا دن پہلے، زیادہ سے زیادہ 31) — وقتِ آمد/روانگی کے ساتھ */
  recent: AttendanceDayTime[];
  present: number;
  absent: number;
  leave: number;
  sick: number;
  total: number;
  /** حاضر ÷ نشان زدہ دن × 100؛ کوئی دن نہ ہو تو 0 */
  percentage: number;
}

export function buildTeacherAttendanceHistory(
  rows: {
    date: string;
    status: AttendanceStatus;
    check_in?: string | null;
    check_out?: string | null;
  }[],
): TeacherAttendanceHistory {
  const history: TeacherAttendanceHistory = {
    months: [],
    recent: [],
    present: 0,
    absent: 0,
    leave: 0,
    sick: 0,
    total: 0,
    percentage: 0,
  };
  const byMonth = new Map<string, TeacherAttendanceMonth>();
  for (const r of rows) {
    const month = r.date.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    let m = byMonth.get(month);
    if (!m) {
      m = { month, present: 0, absent: 0, leave: 0, sick: 0, total: 0 };
      byMonth.set(month, m);
    }
    if (r.status === "present") {
      m.present++;
      history.present++;
    } else if (r.status === "absent") {
      m.absent++;
      history.absent++;
    } else if (r.status === "leave") {
      m.leave++;
      history.leave++;
    } else if (r.status === "sick") {
      m.sick++;
      history.sick++;
    } else {
      continue;
    }
    m.total++;
    history.total++;
  }
  history.months = [...byMonth.values()].sort((a, b) =>
    a.month < b.month ? 1 : a.month > b.month ? -1 : 0,
  );
  history.recent = rows
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date))
    .map((r) => ({
      date: r.date,
      status: r.status,
      check_in: r.check_in ?? null,
      check_out: r.check_out ?? null,
    }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 31);
  history.percentage =
    history.total > 0 ? (history.present / history.total) * 100 : 0;
  return history;
}

/**
 * وقتِ آمد / وقتِ روانگی (اساتذہ و عملہ) — اختیاری کھیت۔
 * شکل ہمیشہ "HH:MM" (24 گھنٹے) محفوظ ہوتی ہے؛ دکھاتے وقت
 * 12 گھنٹے + صبح/شام بنتا ہے۔ ہلکا حساب، Intl نہیں۔
 */
export function normalizeAttendanceTime(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** خالی = درست (اختیاری)؛ بھرا ہو تو شکل درست ہو */
export function isValidAttendanceTimeInput(value: string): boolean {
  return value.trim() === "" || normalizeAttendanceTime(value) !== null;
}

/** دونوں بھرے ہوں تو روانگی آمد سے پہلے نہ ہو */
export function isAttendanceTimeOrderValid(
  checkIn: string | null,
  checkOut: string | null,
): boolean {
  if (!checkIn || !checkOut) return true;
  return checkOut >= checkIn;
}

/** "07:45" ← "7:45 صبح"؛ "13:30" ← "1:30 شام"؛ خالی ← "—" */
export function formatAttendanceTime(
  value: string | null | undefined,
  lang: "ur" | "ar" = "ur",
): string {
  const norm = normalizeAttendanceTime(value);
  if (!norm) return "—";
  const h24 = Number(norm.slice(0, 2));
  const min = norm.slice(3, 5);
  const suffix =
    lang === "ar" ? (h24 < 12 ? "صباحًا" : "مساءً") : h24 < 12 ? "صبح" : "شام";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${min} ${suffix}`;
}
