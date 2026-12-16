/**
 * رپورٹ صفحوں کے مجموعے — RPC (SQL 085) کے جواب کی جانچ اور پرانے
 * رستے کا وہی حساب۔
 *
 * صفحے پہلے RPC سے مجموعے منگواتے ہیں؛ RPC نہ چلے (SQL 085 ابھی
 * نہیں چلی) یا شکل ٹھیک نہ ہو تو پرانا رستہ ساری قطاریں منگوا کر
 * یہی فنکشن وہی عدد بناتے ہیں۔ اصول دونوں میں ایک ہے:
 *   * صرف فعال ریکارڈ مجموعوں میں، منسوخ صرف نمبروں کی فہرست میں
 *   * زکوٰۃ/عشر صرف وصولی (kind = 'received') — وکالت کا اصول
 *   * شعبے کا فلٹر صفحہ پہلے لگا کر قطاریں دیتا ہے (پرانا رستہ)؛
 *     RPC میں وہی فلٹر ڈیٹا بیس کے اندر لگتا ہے
 */
import { feeForStudent, type FeeScheduleEntry } from "@/lib/feeSchedule";
import {
  studentStrength,
  type StudentStrength,
} from "@/lib/studentStrength";
import type { YearSummary } from "@/lib/academicYears";
import type { SectionId } from "@/lib/students";

/**
 * مؤثر شعبوں سے RPC کا p_section: کوئی شعبہ نہیں → '__none__'
 * (کچھ نہیں آئے گا، جیسے پرانے فلٹر میں)، ایک شعبہ → وہی،
 * دونوں → null (اجازت والے دونوں، RPC اندر جانچتا ہے)۔
 */
export function sectionParam(
  effectiveSections: Set<SectionId>,
): string | null {
  if (effectiveSections.size === 0) return "__none__";
  if (effectiveSections.size === 1) return [...effectiveSections][0];
  return null;
}

/** "2026-12-16" کا اگلا دن — مالیاتی رپورٹ کی آخری تاریخ شامل رکھنے کے لیے */
export function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** عدد یا عدد والی عبارت قبول؛ منفی/خراب ہو تو undefined (ناکامی) */
function parseCount(value: unknown): number | undefined {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// ------------------------------------------------------------
// مالی خلاصہ (get_finance_report) — ماہانہ/سالانہ/مالیاتی/رپورٹس
// ------------------------------------------------------------

export interface FinanceMonthTotals {
  fees: number;
  donations: number;
  zakat: number;
  ushr: number;
  expenses: number;
}

/** رپورٹس صفحے پر تازہ ترین امتحان — اس سے زیادہ نہیں دکھتے (1102) */
export const REPORT_EXAMS_LIMIT = 10;
/** منسوخ نمبر دکھانے کی حد — کل گنتی الگ آتی ہے (1102) */
export const VOIDED_NUMBERS_LIMIT = 50;

export interface FinanceReport {
  feesTotal: number;
  feesCount: number;
  donationsTotal: number;
  donationsCount: number;
  zakatReceived: number;
  ushrReceived: number;
  expensesTotal: number;
  expensesCount: number;
  /** خرچ کی مد وار رقم (صرف وہ مدیں جن میں خرچ ہوا) */
  byCategory: Map<string, number>;
  /** منسوخ رسید/واؤچر نمبر، پہلے 50 (ترتیب: فیس، اخراجات، عطیات، زکوٰۃ، عشر) */
  voidedNumbers: string[];
  /** منسوخ نمبروں کی کل گنتی (دکھائے گئے 50 سے زیادہ ہو سکتے ہیں) */
  voidedTotal: number;
  /** مہینہ وار مجموعے، کلید "2026-12" (صرف سالانہ صفحے کے لیے) */
  byMonth: Map<string, FinanceMonthTotals>;
}

/** RPC کا جواب جانچیں — شکل ٹھیک نہ ہو تو null (پرانا رستہ چلے گا) */
export function parseFinanceReport(data: unknown): FinanceReport | null {
  if (!isRecord(data)) return null;
  const feesTotal = parseCount(data.fees_total);
  const feesCount = parseCount(data.fees_count);
  const donationsTotal = parseCount(data.donations_total);
  const donationsCount = parseCount(data.donations_count);
  const zakatReceived = parseCount(data.zakat_received);
  const ushrReceived = parseCount(data.ushr_received);
  const expensesTotal = parseCount(data.expenses_total);
  const expensesCount = parseCount(data.expenses_count);
  if (
    feesTotal === undefined ||
    feesCount === undefined ||
    donationsTotal === undefined ||
    donationsCount === undefined ||
    zakatReceived === undefined ||
    ushrReceived === undefined ||
    expensesTotal === undefined ||
    expensesCount === undefined ||
    !Array.isArray(data.by_category) ||
    !Array.isArray(data.voided_numbers) ||
    !Array.isArray(data.by_month)
  ) {
    return null;
  }
  const byCategory = new Map<string, number>();
  for (const row of data.by_category) {
    if (!isRecord(row) || typeof row.category !== "string") return null;
    const total = parseCount(row.total);
    if (total === undefined) return null;
    byCategory.set(row.category, total);
  }
  // صرف پہلے 50 رکھیں — باقی صرف گنے جاتے ہیں، صفحے پر نہیں آتے
  const voidedNumbers: string[] = [];
  let voidedTotal = 0;
  for (const n of data.voided_numbers) {
    if (typeof n !== "string") {
      if (voidedNumbers.length < VOIDED_NUMBERS_LIMIT) return null;
      continue;
    }
    if (!n) continue;
    voidedTotal += 1;
    if (voidedNumbers.length < VOIDED_NUMBERS_LIMIT) voidedNumbers.push(n);
  }
  const byMonth = new Map<string, FinanceMonthTotals>();
  for (const row of data.by_month) {
    if (!isRecord(row) || typeof row.month !== "string") return null;
    const fees = parseCount(row.fees);
    const donations = parseCount(row.donations);
    const zakat = parseCount(row.zakat);
    const ushr = parseCount(row.ushr);
    const expenses = parseCount(row.expenses);
    if (
      fees === undefined ||
      donations === undefined ||
      zakat === undefined ||
      ushr === undefined ||
      expenses === undefined
    ) {
      return null;
    }
    byMonth.set(row.month, { fees, donations, zakat, ushr, expenses });
  }
  return {
    feesTotal,
    feesCount,
    donationsTotal,
    donationsCount,
    zakatReceived,
    ushrReceived,
    expensesTotal,
    expensesCount,
    byCategory,
    voidedNumbers,
    voidedTotal,
    byMonth,
  };
}

export interface FinanceLegacyRows {
  fees: { amount: number; fee_month?: string }[];
  donations: { amount: number; donation_date?: string }[];
  zakat: { kind: string; amount: number; record_date?: string }[];
  ushr: { kind: string; amount: number; record_date?: string }[];
  expenses: { amount: number; category?: string; expense_date?: string }[];
  voidedNumbers: string[];
}

/**
 * پرانا رستہ — شعبے کے فلٹر کے بعد کی قطاروں سے وہی مالی خلاصہ۔
 * مہینہ وار کے لیے قطاروں میں fee_month / تاریخیں ہونی چاہئیں
 * (سالانہ صفحہ)؛ نہ ہوں تو byMonth خالی رہے گا۔
 */
export function legacyFinanceReport(rows: FinanceLegacyRows): FinanceReport {
  const sum = (list: { amount: number }[]) =>
    list.reduce((s, r) => s + (r.amount ?? 0), 0);
  const received = <T extends { kind: string; amount: number }>(list: T[]) =>
    list.filter((r) => r.kind === "received");

  const byCategory = new Map<string, number>();
  for (const e of rows.expenses) {
    if (e.category === undefined) continue;
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
  }

  const byMonth = new Map<string, FinanceMonthTotals>();
  const monthOf = (key: string | undefined): FinanceMonthTotals | null => {
    if (!key) return null;
    let m = byMonth.get(key);
    if (!m) {
      m = { fees: 0, donations: 0, zakat: 0, ushr: 0, expenses: 0 };
      byMonth.set(key, m);
    }
    return m;
  };
  for (const f of rows.fees) {
    const m = monthOf(f.fee_month);
    if (m) m.fees += f.amount ?? 0;
  }
  for (const d of rows.donations) {
    const m = monthOf(d.donation_date?.slice(0, 7));
    if (m) m.donations += d.amount ?? 0;
  }
  for (const z of received(rows.zakat)) {
    const m = monthOf(z.record_date?.slice(0, 7));
    if (m) m.zakat += z.amount ?? 0;
  }
  for (const u of received(rows.ushr)) {
    const m = monthOf(u.record_date?.slice(0, 7));
    if (m) m.ushr += u.amount ?? 0;
  }
  for (const e of rows.expenses) {
    const m = monthOf(e.expense_date?.slice(0, 7));
    if (m) m.expenses += e.amount ?? 0;
  }

  return {
    feesTotal: sum(rows.fees),
    feesCount: rows.fees.length,
    donationsTotal: sum(rows.donations),
    donationsCount: rows.donations.length,
    zakatReceived: sum(received(rows.zakat)),
    ushrReceived: sum(received(rows.ushr)),
    expensesTotal: sum(rows.expenses),
    expensesCount: rows.expenses.length,
    byCategory,
    voidedNumbers: rows.voidedNumbers
      .filter(Boolean)
      .slice(0, VOIDED_NUMBERS_LIMIT),
    voidedTotal: rows.voidedNumbers.filter(Boolean).length,
    byMonth,
  };
}

// ------------------------------------------------------------
// رپورٹس صفحے کی گنتیاں (get_reports_summary)
// ------------------------------------------------------------

export interface AttendanceCounts {
  present: number;
  absent: number;
  leave: number;
  sick: number;
}

export interface ReportsSummary {
  studentsActive: number;
  studentsWithdrawn: number;
  activeByDepartment: Map<string, number>;
  strength: StudentStrength;
  arrearsCount: number;
  teachersActive: number;
  staffActive: number;
  attStudents: AttendanceCounts;
  attTeachers: AttendanceCounts;
  /** تازہ ترین امتحان، زیادہ سے زیادہ 10 */
  exams: {
    id: string;
    name: string;
    exam_date: string;
    participants: number;
  }[];
  /** امتحانوں کی کل گنتی (دکھائے گئے 10 سے زیادہ ہو سکتے ہیں) */
  examsTotal: number;
  noticesActive: number;
  documentsTotal: number;
  documentsExpired: number;
}

interface StrengthCountRow {
  department: string;
  class_name: string | null;
  section: string | null;
  count: number;
}

/**
 * گنتیوں سے شعبہ وار خلاصہ — studentStrength والا ہی اصول:
 * جماعت کا نام کاٹ کر (خالی ہو تو "—")، بنین کے علاوہ سب بنات،
 * شعبے دی گئی ترتیب میں، جماعتیں اردو ترتیب میں۔
 */
export function strengthFromCounts(
  rows: StrengthCountRow[],
  departmentOrder: readonly string[],
): StudentStrength {
  const byDept = new Map<
    string,
    Map<string, { className: string; banin: number; banat: number; total: number }>
  >();
  for (const r of rows) {
    const className = (r.class_name ?? "").trim() || "—";
    if (!byDept.has(r.department)) byDept.set(r.department, new Map());
    const classes = byDept.get(r.department)!;
    if (!classes.has(className)) {
      classes.set(className, { className, banin: 0, banat: 0, total: 0 });
    }
    const row = classes.get(className)!;
    if ((r.section ?? "banat") === "banin") row.banin += r.count;
    else row.banat += r.count;
    row.total += r.count;
  }
  const departments = [];
  for (const dept of departmentOrder) {
    const classes = byDept.get(dept);
    if (!classes || classes.size === 0) continue;
    // سادہ موازنہ — localeCompare کا Intl کولیشن 10ms حد میں بھاری ہے
    const deptRows = [...classes.values()]
      .sort((a, b) =>
        a.className < b.className ? -1 : a.className > b.className ? 1 : 0,
      )
      .map((r) => ({ department: dept, ...r }));
    departments.push({
      department: dept,
      rows: deptRows,
      banin: deptRows.reduce((s, r) => s + r.banin, 0),
      banat: deptRows.reduce((s, r) => s + r.banat, 0),
      total: deptRows.reduce((s, r) => s + r.total, 0),
    });
  }
  return {
    departments,
    banin: departments.reduce((s, d) => s + d.banin, 0),
    banat: departments.reduce((s, d) => s + d.banat, 0),
    total: departments.reduce((s, d) => s + d.total, 0),
  };
}

function parseAttendance(value: unknown): AttendanceCounts | null {
  if (!isRecord(value)) return null;
  const present = parseCount(value.present);
  const absent = parseCount(value.absent);
  const leave = parseCount(value.leave);
  const sick = parseCount(value.sick);
  if (
    present === undefined ||
    absent === undefined ||
    leave === undefined ||
    sick === undefined
  ) {
    return null;
  }
  return { present, absent, leave, sick };
}

/** RPC کا جواب جانچیں — شکل ٹھیک نہ ہو تو null (پرانا رستہ چلے گا) */
export function parseReportsSummary(
  data: unknown,
  departmentOrder: readonly string[],
): ReportsSummary | null {
  if (!isRecord(data)) return null;
  const studentsActive = parseCount(data.students_active);
  const studentsWithdrawn = parseCount(data.students_withdrawn);
  const arrearsCount = parseCount(data.arrears_count);
  const teachersActive = parseCount(data.teachers_active);
  const staffActive = parseCount(data.staff_active);
  const noticesActive = parseCount(data.notices_active);
  const documentsTotal = parseCount(data.documents_total);
  const documentsExpired = parseCount(data.documents_expired);
  const attStudents = parseAttendance(data.att_students);
  const attTeachers = parseAttendance(data.att_teachers);
  if (
    studentsActive === undefined ||
    studentsWithdrawn === undefined ||
    arrearsCount === undefined ||
    teachersActive === undefined ||
    staffActive === undefined ||
    noticesActive === undefined ||
    documentsTotal === undefined ||
    documentsExpired === undefined ||
    !attStudents ||
    !attTeachers ||
    !Array.isArray(data.active_by_department) ||
    !Array.isArray(data.strength_counts) ||
    !Array.isArray(data.exams)
  ) {
    return null;
  }
  const activeByDepartment = new Map<string, number>();
  for (const row of data.active_by_department) {
    if (!isRecord(row) || typeof row.department !== "string") return null;
    const count = parseCount(row.count);
    if (count === undefined) return null;
    activeByDepartment.set(row.department, count);
  }
  const strengthRows: StrengthCountRow[] = [];
  for (const row of data.strength_counts) {
    if (
      !isRecord(row) ||
      typeof row.department !== "string" ||
      !(row.class_name === null || typeof row.class_name === "string") ||
      !(row.section === null || typeof row.section === "string")
    ) {
      return null;
    }
    const count = parseCount(row.count);
    if (count === undefined) return null;
    strengthRows.push({
      department: row.department,
      class_name: row.class_name,
      section: row.section,
      count,
    });
  }
  // صرف تازہ ترین 10 جانچ کر رکھیں — باقی صرف گنتی میں آتے ہیں
  const exams: ReportsSummary["exams"] = [];
  for (const row of data.exams.slice(0, REPORT_EXAMS_LIMIT)) {
    if (
      !isRecord(row) ||
      typeof row.id !== "string" ||
      typeof row.name !== "string" ||
      typeof row.exam_date !== "string"
    ) {
      return null;
    }
    const participants = parseCount(row.participants);
    if (participants === undefined) return null;
    exams.push({
      id: row.id,
      name: row.name,
      exam_date: row.exam_date,
      participants,
    });
  }
  return {
    studentsActive,
    studentsWithdrawn,
    activeByDepartment,
    strength: strengthFromCounts(strengthRows, departmentOrder),
    arrearsCount,
    teachersActive,
    staffActive,
    attStudents,
    attTeachers,
    exams,
    examsTotal: data.exams.length,
    noticesActive,
    documentsTotal,
    documentsExpired,
  };
}

export interface ReportsLegacyRows {
  students: {
    id: string;
    department: string;
    status: string;
    section: string | null;
    class_name: string | null;
    fee_discount?: number | null;
  }[];
  teachers: { status: string }[];
  staff: { status: string }[];
  attStudents: { status: string }[];
  attTeachers: { status: string }[];
  exams: { id: string; name: string; exam_date: string }[];
  results: { exam_id: string; student_id: string }[];
  notices: { status: string }[];
  documents: { status: string; expiry_date: string | null }[];
  schedule: FeeScheduleEntry[];
  paidStudentIds: Set<string>;
  /** امتحانوں کی کل گنتی — قطاریں صرف تازہ ترین 10 ہوں تو یہ دیں */
  examsTotal?: number;
  today: string;
  departmentOrder: readonly string[];
}

/**
 * پرانا رستہ — شعبے کے فلٹر کے بعد کی قطاروں سے وہی گنتیاں
 * (رپورٹس صفحے کا پرانا حساب، لفظ بہ لفظ وہی اصول)۔
 */
export function legacyReportsSummary(
  rows: ReportsLegacyRows,
): ReportsSummary {
  const countStatus = (list: { status: string }[], status: string) =>
    list.filter((r) => r.status === status).length;
  const attendance = (list: { status: string }[]): AttendanceCounts => ({
    present: countStatus(list, "present"),
    absent: countStatus(list, "absent"),
    leave: countStatus(list, "leave"),
    sick: countStatus(list, "sick"),
  });

  const studentsActive = rows.students.filter((s) => s.status === "active");
  const activeByDepartment = new Map<string, number>();
  for (const s of studentsActive) {
    activeByDepartment.set(
      s.department,
      (activeByDepartment.get(s.department) ?? 0) + 1,
    );
  }
  const arrearsCount = studentsActive.filter(
    (s) =>
      (feeForStudent(
        rows.schedule,
        s.department as FeeScheduleEntry["department"],
        s.class_name,
        s.fee_discount,
      ) ?? 0) > 0 && !rows.paidStudentIds.has(s.id),
  ).length;

  const participantsByExam = new Map<string, Set<string>>();
  for (const r of rows.results) {
    if (!participantsByExam.has(r.exam_id)) {
      participantsByExam.set(r.exam_id, new Set());
    }
    participantsByExam.get(r.exam_id)!.add(r.student_id);
  }

  return {
    studentsActive: studentsActive.length,
    studentsWithdrawn: countStatus(rows.students, "withdrawn"),
    activeByDepartment,
    strength: studentStrength(studentsActive, rows.departmentOrder),
    arrearsCount,
    teachersActive: countStatus(rows.teachers, "active"),
    staffActive: countStatus(rows.staff, "active"),
    attStudents: attendance(rows.attStudents),
    attTeachers: attendance(rows.attTeachers),
    exams: rows.exams.slice(0, REPORT_EXAMS_LIMIT).map((e) => ({
      id: e.id,
      name: e.name,
      exam_date: e.exam_date,
      participants: participantsByExam.get(e.id)?.size ?? 0,
    })),
    examsTotal: rows.examsTotal ?? rows.exams.length,
    noticesActive: countStatus(rows.notices, "active"),
    documentsTotal: rows.documents.length,
    documentsExpired: rows.documents.filter(
      (d) => d.status === "active" && d.expiry_date && d.expiry_date < rows.today,
    ).length,
  };
}

// ------------------------------------------------------------
// سال کی رپورٹ کی گنتیاں (get_year_report_counts)
// ------------------------------------------------------------

export interface YearCountRow {
  class_name: string | null;
  department: string | null;
  section: string | null;
  status: string;
  count: number;
}

/** RPC کا جواب جانچیں — شکل ٹھیک نہ ہو تو null (پرانا رستہ چلے گا) */
export function parseYearCounts(data: unknown): YearCountRow[] | null {
  if (!Array.isArray(data)) return null;
  const rows: YearCountRow[] = [];
  for (const row of data) {
    if (
      !isRecord(row) ||
      !(row.class_name === null || typeof row.class_name === "string") ||
      !(row.department === null || typeof row.department === "string") ||
      !(row.section === null || typeof row.section === "string") ||
      typeof row.status !== "string"
    ) {
      return null;
    }
    const count = parseCount(row.count);
    if (count === undefined) return null;
    rows.push({
      class_name: row.class_name,
      department: row.department,
      section: row.section,
      status: row.status,
      count,
    });
  }
  return rows;
}

/**
 * گنتیوں سے سال کا خلاصہ — buildYearSummary والا ہی اصول:
 * خارج (withdrawn) کے علاوہ سب فعال، جماعت خالی ہو تو دیا ہوا نام،
 * ترتیب شعبہ → حصہ → جماعت۔
 */
export function yearSummaryFromCounts(
  rows: YearCountRow[],
  noClassLabel: string,
): YearSummary {
  let active = 0;
  let withdrawn = 0;
  const deptMap = new Map<string, { active: number; withdrawn: number }>();
  const classMap = new Map<
    string,
    {
      class_name: string;
      department: string;
      section: string;
      active: number;
      withdrawn: number;
      total: number;
    }
  >();
  for (const e of rows) {
    const isWithdrawn = e.status === "withdrawn";
    if (isWithdrawn) withdrawn += e.count;
    else active += e.count;
    const department = e.department as string;
    const section = e.section as string;
    const d = deptMap.get(department) ?? { active: 0, withdrawn: 0 };
    if (isWithdrawn) d.withdrawn += e.count;
    else d.active += e.count;
    deptMap.set(department, d);
    const className = e.class_name ?? noClassLabel;
    const key = `${department}|${section}|${className}`;
    const c = classMap.get(key) ?? {
      class_name: className,
      department,
      section,
      active: 0,
      withdrawn: 0,
      total: 0,
    };
    if (isWithdrawn) c.withdrawn += e.count;
    else c.active += e.count;
    c.total += e.count;
    classMap.set(key, c);
  }
  const byDepartment = [...deptMap.entries()]
    .map(([department, v]) => ({
      department,
      active: v.active,
      withdrawn: v.withdrawn,
      total: v.active + v.withdrawn,
    }))
    .sort((a, b) => (a.department < b.department ? -1 : 1));
  const byClass = [...classMap.values()].sort((a, b) =>
    a.department !== b.department
      ? a.department < b.department
        ? -1
        : 1
      : a.section !== b.section
        ? a.section < b.section
          ? -1
          : 1
        : a.class_name < b.class_name
          ? -1
          : 1,
  );
  return { total: active + withdrawn, active, withdrawn, byDepartment, byClass };
}
