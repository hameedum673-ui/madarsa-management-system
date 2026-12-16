/**
 * باقی فہرستوں/خلاصوں کے مجموعے — RPC (SQL 086) کے جواب کی جانچ
 * اور RPC کے بعد کا وہی حساب جو صفحے پہلے ساری قطاروں سے کرتے تھے۔
 *
 * صفحے پہلے RPC سے مجموعے/گنتیاں منگواتے ہیں؛ RPC نہ چلے (SQL 086
 * ابھی نہیں چلی) یا شکل ٹھیک نہ ہو تو پرانا رستہ ساری قطاریں منگوا
 * کر وہی عدد بناتا ہے۔ اصول دونوں میں ایک ہے:
 *   * صرف فعال ریکارڈ مجموعوں میں، منسوخ شامل نہیں
 *   * زکوٰۃ/عشر کے کل میں صرف وصولی؛ عطیہ دہندگان میں سارے فعال
 *   * شعبے کا فلٹر/اجازت صفحے والا ہی (RPC میں وہی لگتا ہے)
 *   * پوزیشن برابر نمبر والوں کی ایک جیسی، درجہ فیصد سے
 */
import type { ClassAttendanceRow } from "@/lib/classAttendance";
import type { ClassFeeRow } from "@/lib/classFeeSummary";
import type { DonorRow } from "@/lib/donorSummary";
import type { AttendanceCounts } from "@/lib/lowAttendance";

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

function strOrNull(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : undefined;
}

/** فہرست کا کل (get_list_total) — عدد نہ ہو تو null (پرانا رستہ) */
export function parseListTotal(data: unknown): number | null {
  const n = parseCount(data);
  return n === undefined ? null : n;
}

// ------------------------------------------------------------
// فنڈز کا ملا ہوا صفحہ (get_funds_page)
// ------------------------------------------------------------

export interface FundsPageRow {
  id: string;
  receipt_number: string;
  fund: string;
  kind?: string;
  name: string;
  amount: number;
  date: string;
  payment_method: string;
  status: string;
  section: string;
}

export interface FundsPage {
  count: number;
  totals: { zakat: number; ushr: number; sadaqah: number; other: number };
  rows: FundsPageRow[];
}

export function parseFundsPage(data: unknown): FundsPage | null {
  if (!isRecord(data) || !Array.isArray(data.rows)) return null;
  const count = parseCount(data.count);
  const zakat = parseCount(data.total_zakat);
  const ushr = parseCount(data.total_ushr);
  const sadaqah = parseCount(data.total_sadaqah);
  const other = parseCount(data.total_other);
  if (
    count === undefined ||
    zakat === undefined ||
    ushr === undefined ||
    sadaqah === undefined ||
    other === undefined
  ) {
    return null;
  }
  const rows: FundsPageRow[] = [];
  for (const r of data.rows) {
    if (!isRecord(r)) return null;
    const amount = parseCount(r.amount);
    if (
      typeof r.id !== "string" ||
      typeof r.receipt_number !== "string" ||
      typeof r.fund !== "string" ||
      typeof r.name !== "string" ||
      amount === undefined ||
      typeof r.date !== "string" ||
      typeof r.payment_method !== "string" ||
      typeof r.status !== "string"
    ) {
      return null;
    }
    rows.push({
      id: r.id,
      receipt_number: r.receipt_number,
      fund: r.fund,
      kind: typeof r.kind === "string" ? r.kind : undefined,
      name: r.name,
      amount,
      date: r.date,
      payment_method: r.payment_method,
      status: r.status,
      section: typeof r.section === "string" ? r.section : "banat",
    });
  }
  return { count, totals: { zakat, ushr, sadaqah, other }, rows };
}

// ------------------------------------------------------------
// داخلے کی گنتیاں (get_admissions_counts)
// ------------------------------------------------------------

export interface AdmissionsCounts {
  all: number;
  pending: number;
  approved: number;
  rejected: number;
}

export function parseAdmissionsCounts(
  data: unknown,
): AdmissionsCounts | null {
  if (!isRecord(data)) return null;
  const all = parseCount(data.all);
  const pending = parseCount(data.pending);
  const approved = parseCount(data.approved);
  const rejected = parseCount(data.rejected);
  if (
    all === undefined ||
    pending === undefined ||
    approved === undefined ||
    rejected === undefined
  ) {
    return null;
  }
  return { all, pending, approved, rejected };
}

/** پرانا رستہ — حالت والی قطاروں سے وہی گنتی */
export function legacyAdmissionsCounts(
  rows: { status: string }[],
): AdmissionsCounts {
  const counts: AdmissionsCounts = {
    all: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  };
  for (const row of rows) {
    counts.all += 1;
    if (row.status === "pending") counts.pending += 1;
    else if (row.status === "approved") counts.approved += 1;
    else if (row.status === "rejected") counts.rejected += 1;
  }
  return counts;
}

// ------------------------------------------------------------
// کم حاضری (get_low_attendance) — گنتی سے فیصد، پرانا اصول
// ------------------------------------------------------------

export interface LowAttendanceRow {
  id: string;
  name: string;
  father_name: string;
  class_name: string | null;
  guardian_phone: string | null;
  whatsapp_number: string | null;
  position: string | null;
  counts: AttendanceCounts;
}

export function countsFromParts(parts: {
  present: number;
  absent: number;
  leave: number;
  sick: number;
}): AttendanceCounts {
  const total = parts.present + parts.absent + parts.leave + parts.sick;
  return {
    ...parts,
    total,
    percentage: total === 0 ? 0 : (parts.present / total) * 100,
  };
}

export function parseLowAttendance(
  data: unknown,
): LowAttendanceRow[] | null {
  if (!Array.isArray(data)) return null;
  const rows: LowAttendanceRow[] = [];
  for (const r of data) {
    if (!isRecord(r)) return null;
    const present = parseCount(r.present);
    const absent = parseCount(r.absent);
    const leave = parseCount(r.leave);
    const sick = parseCount(r.sick);
    const className = strOrNull(r.class_name);
    const guardianPhone = strOrNull(r.guardian_phone);
    const whatsapp = strOrNull(r.whatsapp_number);
    const position = strOrNull(r.position);
    if (
      typeof r.id !== "string" ||
      typeof r.name !== "string" ||
      typeof r.father_name !== "string" ||
      present === undefined ||
      absent === undefined ||
      leave === undefined ||
      sick === undefined ||
      className === undefined ||
      guardianPhone === undefined ||
      whatsapp === undefined ||
      position === undefined
    ) {
      return null;
    }
    rows.push({
      id: r.id,
      name: r.name,
      father_name: r.father_name,
      class_name: className,
      guardian_phone: guardianPhone,
      whatsapp_number: whatsapp,
      position,
      counts: countsFromParts({ present, absent, leave, sick }),
    });
  }
  return rows;
}

// ------------------------------------------------------------
// جماعت وار حاضری خلاصہ (get_class_attendance_summary)
// ------------------------------------------------------------

export interface ClassAttSummaryRow {
  department: string;
  section: string;
  class_name: string | null;
  total: number;
  marked: number;
  present: number;
}

export function parseClassAttSummary(
  data: unknown,
): ClassAttSummaryRow[] | null {
  if (!Array.isArray(data)) return null;
  const rows: ClassAttSummaryRow[] = [];
  for (const r of data) {
    if (!isRecord(r)) return null;
    const total = parseCount(r.total);
    const marked = parseCount(r.marked);
    const present = parseCount(r.present);
    const className = strOrNull(r.class_name);
    if (
      typeof r.department !== "string" ||
      typeof r.section !== "string" ||
      total === undefined ||
      marked === undefined ||
      present === undefined ||
      className === undefined
    ) {
      return null;
    }
    rows.push({
      department: r.department,
      section: r.section,
      class_name: className,
      total,
      marked,
      present,
    });
  }
  return rows;
}

/**
 * گنتیوں سے وہی خلاصہ جو classAttendanceSummary بناتا تھا:
 * فیصد حاضر/کل (نشان نہ لگا ہو تو null)، کم فیصد پہلے،
 * حاضری نہ لگی جماعتیں آخر میں۔
 */
export function classAttRowsFromCounts(
  rows: ClassAttSummaryRow[],
): ClassAttendanceRow[] {
  const out: ClassAttendanceRow[] = rows.map((r) => ({
    department: r.department,
    section: r.section,
    className: r.class_name ?? "",
    total: r.total,
    marked: r.marked,
    present: r.present,
    percentage: r.marked === 0 ? null : (r.present / r.total) * 100,
  }));
  out.sort((a, b) => {
    if (a.percentage === null && b.percentage === null)
      return a.className.localeCompare(b.className, "ur");
    if (a.percentage === null) return 1;
    if (b.percentage === null) return -1;
    return a.percentage - b.percentage;
  });
  return out;
}

// ------------------------------------------------------------
// غیر حاضر طلبہ (get_absent_students)
// ------------------------------------------------------------

export interface AbsentStudentRow {
  id: string;
  name: string;
  father_name: string;
  class_name: string | null;
  guardian_phone: string | null;
  whatsapp_number: string | null;
  status: string;
}

export function parseAbsentStudents(
  data: unknown,
): AbsentStudentRow[] | null {
  if (!Array.isArray(data)) return null;
  const rows: AbsentStudentRow[] = [];
  for (const r of data) {
    if (!isRecord(r)) return null;
    const className = strOrNull(r.class_name);
    const guardianPhone = strOrNull(r.guardian_phone);
    const whatsapp = strOrNull(r.whatsapp_number);
    if (
      typeof r.id !== "string" ||
      typeof r.name !== "string" ||
      typeof r.father_name !== "string" ||
      typeof r.status !== "string" ||
      className === undefined ||
      guardianPhone === undefined ||
      whatsapp === undefined
    ) {
      return null;
    }
    rows.push({
      id: r.id,
      name: r.name,
      father_name: r.father_name,
      class_name: className,
      guardian_phone: guardianPhone,
      whatsapp_number: whatsapp,
      status: r.status,
    });
  }
  return rows;
}

// ------------------------------------------------------------
// ادا شدہ فیس فی طالب علم (get_fee_paid_by_student)
// ------------------------------------------------------------

export function parsePaidByStudent(
  data: unknown,
): Map<string, number> | null {
  if (!Array.isArray(data)) return null;
  const map = new Map<string, number>();
  for (const r of data) {
    if (!isRecord(r) || typeof r.student_id !== "string") return null;
    const total = parseCount(r.total);
    if (total === undefined) return null;
    map.set(r.student_id, total);
  }
  return map;
}

/** پرانا رستہ — ادائیگی والی قطاروں سے وہی نقشہ */
export function legacyPaidByStudent(
  rows: { student_id: string; amount: number }[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const p of rows) {
    map.set(p.student_id, (map.get(p.student_id) ?? 0) + p.amount);
  }
  return map;
}

// ------------------------------------------------------------
// جماعت وار فیس خلاصہ (get_class_fee_summary)
// ------------------------------------------------------------

export interface ClassFeeSummaryRow {
  department: string;
  class_name: string;
  section: string;
  students: number;
  expected: number;
  collected: number;
}

export function parseClassFeeSummary(
  data: unknown,
): ClassFeeSummaryRow[] | null {
  if (!Array.isArray(data)) return null;
  const rows: ClassFeeSummaryRow[] = [];
  for (const r of data) {
    if (!isRecord(r)) return null;
    const students = parseCount(r.students);
    const expected = parseCount(r.expected);
    const collected = parseCount(r.collected);
    if (
      typeof r.department !== "string" ||
      typeof r.class_name !== "string" ||
      typeof r.section !== "string" ||
      students === undefined ||
      expected === undefined ||
      collected === undefined
    ) {
      return null;
    }
    rows.push({
      department: r.department,
      class_name: r.class_name,
      section: r.section,
      students,
      expected,
      collected,
    });
  }
  return rows;
}

/**
 * گنتیوں سے وہی قطاریں/کل جو summarizeClassFees بناتا تھا:
 * باقی = متوقع − وصول (منفی نہیں)، ترتیب شعبہ/جماعت/حصہ۔
 */
export function finishClassFeeSummary(rows: ClassFeeSummaryRow[]): {
  rows: ClassFeeRow[];
  totals: { students: number; expected: number; collected: number; remaining: number };
} {
  const out: ClassFeeRow[] = rows
    .map((r) => ({
      key: `${r.department}|${r.class_name}|${r.section}`,
      department: r.department,
      className: r.class_name,
      section: r.section,
      students: r.students,
      expected: r.expected,
      collected: r.collected,
      remaining: Math.max(0, r.expected - r.collected),
    }))
    .sort(
      (a, b) =>
        a.department.localeCompare(b.department) ||
        a.className.localeCompare(b.className, "ur") ||
        a.section.localeCompare(b.section),
    );
  const totals = out.reduce(
    (acc, r) => ({
      students: acc.students + r.students,
      expected: acc.expected + r.expected,
      collected: acc.collected + r.collected,
      remaining: acc.remaining + r.remaining,
    }),
    { students: 0, expected: 0, collected: 0, remaining: 0 },
  );
  return { rows: out, totals };
}

// ------------------------------------------------------------
// عطیہ دہندگان (get_donor_summary)
// ------------------------------------------------------------

export function parseDonorSummary(data: unknown): {
  rows: DonorRow[];
  totals: { count: number; zakat: number; ushr: number; donation: number; total: number };
} | null {
  if (!Array.isArray(data)) return null;
  const rows: DonorRow[] = [];
  for (const r of data) {
    if (!isRecord(r)) return null;
    const count = parseCount(r.count);
    const zakat = parseCount(r.zakat);
    const ushr = parseCount(r.ushr);
    const donation = parseCount(r.donation);
    const total = parseCount(r.total);
    const phone = strOrNull(r.phone);
    if (
      typeof r.name !== "string" ||
      count === undefined ||
      zakat === undefined ||
      ushr === undefined ||
      donation === undefined ||
      total === undefined ||
      phone === undefined
    ) {
      return null;
    }
    rows.push({
      key: `${r.name.toLowerCase()}|${phone ?? ""}`,
      name: r.name,
      phone,
      count,
      zakat,
      ushr,
      donation,
      total,
    });
  }
  // ترتیب پرانی والی: کل زیادہ پہلے، پھر گنتی، پھر نام
  rows.sort(
    (a, b) =>
      b.total - a.total || b.count - a.count || a.name.localeCompare(b.name),
  );
  const totals = rows.reduce(
    (acc, r) => ({
      count: acc.count + r.count,
      zakat: acc.zakat + r.zakat,
      ushr: acc.ushr + r.ushr,
      donation: acc.donation + r.donation,
      total: acc.total + r.total,
    }),
    { count: 0, zakat: 0, ushr: 0, donation: 0, total: 0 },
  );
  return { rows, totals };
}

// ------------------------------------------------------------
// امتحان: کل نمبر، نتیجہ کارڈ، تعلیمی ریکارڈ
// ------------------------------------------------------------

/** فیصد سے درجہ — مدرسے کا نظام (exams.ts والا ہی اصول) */
export function gradeForPct(pct: number): string {
  if (pct >= 80) return "ممتاز";
  if (pct >= 60) return "جید جدا";
  if (pct >= 50) return "جید";
  if (pct >= 40) return "مقبول";
  return "راسب";
}

export interface ExamTotalRow {
  id: string;
  name: string;
  father_name: string;
  registration_number: string;
  class_name: string | null;
  total: number;
}

export function parseExamTotals(data: unknown): ExamTotalRow[] | null {
  if (!Array.isArray(data)) return null;
  const rows: ExamTotalRow[] = [];
  for (const r of data) {
    if (!isRecord(r)) return null;
    const total = parseCount(r.total);
    const className = strOrNull(r.class_name);
    if (
      typeof r.id !== "string" ||
      typeof r.name !== "string" ||
      typeof r.father_name !== "string" ||
      typeof r.registration_number !== "string" ||
      total === undefined ||
      className === undefined
    ) {
      return null;
    }
    rows.push({
      id: r.id,
      name: r.name,
      father_name: r.father_name,
      registration_number: r.registration_number,
      class_name: className,
      total,
    });
  }
  return rows;
}

export interface ExamSummaryFromTotal {
  studentId: string;
  totalObtained: number;
  totalPossible: number;
  percentage: number;
  grade: string;
  position: number;
}

/**
 * کل نمبروں سے پوزیشن/فیصد/درجہ — summarizeExamResults والا اصول:
 * برابر نمبر والوں کی پوزیشن ایک جیسی (1، 2، 2، 4)۔
 */
export function summariesFromTotals(
  rows: { id: string; total: number }[],
  totalPossible: number,
): Map<string, ExamSummaryFromTotal> {
  const ranked = [...rows].sort((a, b) => b.total - a.total);
  const map = new Map<string, ExamSummaryFromTotal>();
  let currentPosition = 0;
  let previousTotal: number | null = null;
  ranked.forEach((r, index) => {
    if (previousTotal === null || r.total !== previousTotal) {
      currentPosition = index + 1;
      previousTotal = r.total;
    }
    const percentage =
      totalPossible > 0 ? (r.total / totalPossible) * 100 : 0;
    map.set(r.id, {
      studentId: r.id,
      totalObtained: r.total,
      totalPossible,
      percentage,
      grade: gradeForPct(percentage),
      position: currentPosition,
    });
  });
  return map;
}

export interface ExamStudentResult {
  total: number;
  position: number;
  marks: { subject: string; marks_obtained: number }[];
}

/** null جواب = نمبر درج نہیں (یہ ناکامی نہیں)؛ شکل خراب ہو تو undefined */
export function parseExamStudentResult(
  data: unknown,
): ExamStudentResult | null | undefined {
  if (data === null) return null;
  if (!isRecord(data) || !Array.isArray(data.marks)) return undefined;
  const total = parseCount(data.total);
  const position = parseCount(data.position);
  if (total === undefined || position === undefined || position < 1) {
    return undefined;
  }
  const marks: { subject: string; marks_obtained: number }[] = [];
  for (const m of data.marks) {
    if (!isRecord(m) || typeof m.subject !== "string") return undefined;
    const obtained = parseCount(m.marks_obtained);
    if (obtained === undefined) return undefined;
    marks.push({ subject: m.subject, marks_obtained: obtained });
  }
  return { total, position, marks };
}

export interface StudentAcademic {
  attendance: {
    present: number;
    absent: number;
    leave: number;
    sick: number;
    total: number;
  };
  exams: {
    id: string;
    name: string;
    exam_date: string;
    exam_type: string | null;
    subjects_count: number;
    total: number;
    position: number;
  }[];
}

export function parseStudentAcademic(
  data: unknown,
): StudentAcademic | null {
  if (!isRecord(data) || !isRecord(data.attendance)) return null;
  if (!Array.isArray(data.exams)) return null;
  const a = data.attendance;
  const present = parseCount(a.present);
  const absent = parseCount(a.absent);
  const leave = parseCount(a.leave);
  const sick = parseCount(a.sick);
  const total = parseCount(a.total);
  if (
    present === undefined ||
    absent === undefined ||
    leave === undefined ||
    sick === undefined ||
    total === undefined
  ) {
    return null;
  }
  const exams: StudentAcademic["exams"] = [];
  for (const e of data.exams) {
    if (!isRecord(e)) return null;
    const subjectsCount = parseCount(e.subjects_count);
    const examTotal = parseCount(e.total);
    const position = parseCount(e.position);
    const examType = strOrNull(e.exam_type);
    if (
      typeof e.id !== "string" ||
      typeof e.name !== "string" ||
      typeof e.exam_date !== "string" ||
      subjectsCount === undefined ||
      examTotal === undefined ||
      position === undefined ||
      position < 1 ||
      examType === undefined
    ) {
      return null;
    }
    exams.push({
      id: e.id,
      name: e.name,
      exam_date: e.exam_date,
      exam_type: examType,
      subjects_count: subjectsCount,
      total: examTotal,
      position,
    });
  }
  return {
    attendance: { present, absent, leave, sick, total },
    exams,
  };
}

// ------------------------------------------------------------
// طلبہ فہرست — سال والا صفحہ (get_students_year_page)
// ------------------------------------------------------------

export interface StudentsYearPage {
  count: number;
  rows: Record<string, unknown>[];
}

export function parseStudentsYearPage(
  data: unknown,
): StudentsYearPage | null {
  if (!isRecord(data) || !Array.isArray(data.rows)) return null;
  const count = parseCount(data.count);
  if (count === undefined) return null;
  const rows: Record<string, unknown>[] = [];
  for (const r of data.rows) {
    if (!isRecord(r) || typeof r.id !== "string") return null;
    rows.push(r);
  }
  return { count, rows };
}
