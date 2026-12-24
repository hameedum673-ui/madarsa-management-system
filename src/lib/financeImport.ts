/**
 * CSV درآمد — آمدنی (فیس، زکوٰۃ، عشر، عطیات) اور اخراجات ایک ساتھ
 *
 * خالص افعال (کوئی ڈیٹا بیس نہیں): قطار کی جانچ، مد/قسم کا ملان
 * (اردو، عربی اور انگریزی تینوں)، دہراؤ کی پہچان، بند مہینہ۔
 * اصول وہی ہیں جو دستی اندراج میں ہیں — کوئی نرمی نہیں:
 * رقم پورا عدد 1 تا 10,000,000، تاریخ آج سے آگے نہیں،
 * بند مہینے میں اندراج نہیں۔
 */
import { normalizeDate } from "@/lib/csvImport";
import { parseNumber, normalizeDigits } from "@/lib/parseNumber";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/fees";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategory,
} from "@/lib/expenses";
import type { SectionId } from "@/lib/students";

export const FINANCE_IMPORT_MAX_ROWS = 500;

/* ---------- آمدنی ---------- */

export const INCOME_IMPORT_HEADERS = [
  "type",
  "name",
  "registration_number",
  "fee_month",
  "amount",
  "date",
  "section",
  "payment_method",
  "note",
] as const;

export type IncomeImportType = "fee" | "zakat" | "ushr" | "donation" | "other";

export interface IncomeImportRow {
  row: number;
  type: IncomeImportType;
  /** فیس میں طالب علم کا نام، باقی میں دینے والے کا نام */
  name: string;
  registrationNumber: string;
  /** صرف فیس کے لیے YYYY-MM، باقی خالی */
  feeMonth: string;
  amount: number;
  date: string; // YYYY-MM-DD
  /** فیس میں طالب علم کے شعبے سے طے ہوگا — یہاں خالی رہ سکتا ہے */
  section: SectionId | "";
  paymentMethod: PaymentMethod;
  note: string;
}

/* ---------- اخراجات ---------- */

export const EXPENSE_IMPORT_HEADERS = [
  "date",
  "category",
  "title",
  "amount",
  "section",
  "payment_method",
  "note",
] as const;

export interface ExpenseImportRow {
  row: number;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  title: string;
  amount: number;
  section: SectionId;
  paymentMethod: PaymentMethod;
  note: string;
}

/* ---------- مشترکہ مددگار ---------- */

function clean(value: string | undefined, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** موازنے کے لیے: خالی جگہیں سکیڑیں، بڑے/چھوٹے حرف برابر، زکوٰۃ کے نشانات ہٹائیں */
function fold(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670]/g, "") // اعراب/کھڑی زبر وغیرہ
    .replace(/[٬،,]/g, " ")
    .replace(/\s+/g, " ");
}

const TYPE_ALIASES: Record<string, IncomeImportType> = {
  fee: "fee",
  fees: "fee",
  فیس: "fee",
  zakat: "zakat",
  زکات: "zakat",
  زکاة: "zakat",
  زکوۃ: "zakat",
  ushr: "ushr",
  عشر: "ushr",
  donation: "donation",
  donations: "donation",
  sadaqah: "donation",
  sadqa: "donation",
  عطیہ: "donation",
  عطیات: "donation",
  صدقہ: "donation",
  صدقات: "donation",
  "صدقات اور عطیہ": "donation",
  other: "other",
  دیگر: "other",
  أخرى: "other",
};

export function matchIncomeType(value: string): IncomeImportType | null {
  return TYPE_ALIASES[fold(value)] ?? null;
}

const CATEGORY_ARABIC: Record<ExpenseCategory, string> = {
  salary: "راتب",
  electricity: "كهرباء",
  gas: "غاز",
  water: "ماء",
  repair: "صيانة",
  food: "طعام وتموين",
  books: "كتب ولوازم",
  rent: "إيجار",
  other: "أخرى",
};

const CATEGORY_EXTRA: Record<string, ExpenseCategory> = {
  کھانا: "food",
  راشن: "food",
  کتابیں: "books",
  سامان: "books",
  "کتابیں اور سامان": "books",
  تنخواہیں: "salary",
};

/** مد کا ملان — انگریزی کوڈ، اردو نام اور عربی نام تینوں چلیں */
export function matchExpenseCategory(
  value: string,
): ExpenseCategory | null {
  const v = fold(value).replace(/[\s-]+/g, "_");
  if ((EXPENSE_CATEGORIES as string[]).includes(v))
    return v as ExpenseCategory;
  const f = fold(value);
  for (const c of EXPENSE_CATEGORIES) {
    if (fold(EXPENSE_CATEGORY_LABELS[c]) === f) return c;
    if (fold(CATEGORY_ARABIC[c]) === f) return c;
  }
  return CATEGORY_EXTRA[f] ?? null;
}

/** درست مدوں کی فہرست — غلطی کے پیغام کے لیے (اردو نام + انگریزی کوڈ) */
export function expenseCategoryList(): string {
  return EXPENSE_CATEGORIES.map(
    (c) => `${EXPENSE_CATEGORY_LABELS[c]} (${c})`,
  ).join("، ");
}

const METHOD_ALIASES: Record<string, PaymentMethod> = {
  cash: "cash",
  نقد: "cash",
  bank: "bank",
  بینک: "bank",
  "بینک ٹرانسفر": "bank",
  jazzcash: "jazzcash",
  "جاز کیش": "jazzcash",
  easypaisa: "easypaisa",
  "ایزی پیسہ": "easypaisa",
};

/** ادائیگی کا طریقہ — خالی ہو تو نقد (دستی فارم کی طے شدہ شکل) */
export function matchPaymentMethod(value: string): PaymentMethod | null {
  const v = fold(value);
  if (v === "") return "cash";
  const m = METHOD_ALIASES[v] ?? METHOD_ALIASES[v.replace(/\s+/g, "")];
  if (m) return m;
  return (PAYMENT_METHODS as string[]).includes(v)
    ? (v as PaymentMethod)
    : null;
}

/** شعبہ (بنین/بنات) — انگریزی کوڈ اور اردو/عربی نام چلیں؛ خالی پر "" */
export function matchSection(value: string): SectionId | "" | null {
  const v = fold(value);
  if (v === "") return "";
  if (v === "banin" || v === "بنین" || v === "بنون") return "banin";
  if (v === "banat" || v === "بنات") return "banat";
  return null;
}

/**
 * فیس کا مہینہ — دو شکلیں قبول: MM-YYYY (12-2026) اور YYYY-MM
 * (2026-12)۔ درست ہو تو YYYY-MM ورنہ null۔
 */
export function normalizeFeeMonth(value: string): string | null {
  const v = normalizeDigits(value.trim());
  const my = /^(\d{1,2})-(\d{4})$/.exec(v);
  const ym = /^(\d{4})-(\d{1,2})$/.exec(v);
  let month: number, year: number;
  if (my) {
    month = Number(my[1]);
    year = Number(my[2]);
  } else if (ym) {
    year = Number(ym[1]);
    month = Number(ym[2]);
  } else {
    return null;
  }
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  return `${year}-${String(month).padStart(2, "0")}`;
}

function validAmount(raw: string): number | null {
  const amount = parseNumber(raw);
  if (!Number.isInteger(amount) || amount < 1 || amount > 10000000)
    return null;
  return amount;
}

export type FinanceRowErrorKey =
  | "fin_import.err.type_invalid"
  | "fin_import.err.name_required"
  | "fin_import.err.fee_month_required"
  | "fin_import.err.fee_month_invalid"
  | "fin_import.err.amount_invalid"
  | "fin_import.err.date_invalid"
  | "fin_import.err.date_future"
  | "fin_import.err.section_invalid"
  | "fin_import.err.section_denied"
  | "fin_import.err.method_invalid"
  | "fin_import.err.category_invalid"
  | "fin_import.err.title_required"
  | "fin_import.err.closed_month"
  | "fin_import.err.student_not_found"
  | "fin_import.err.student_ambiguous"
  | "fin_import.err.student_section_denied"
  | "fin_import.err.module_denied";

/**
 * آمدنی کی ایک قطار کی جانچ — دستی اندراج والے اصول۔
 * allowedSections: صارف کے اجازت والے شعبے؛ today: کراچی کی آج
 * کی تاریخ (YYYY-MM-DD)؛ closedMonths: بند مہینوں کا سیٹ۔
 * فیس کی قطار میں طالب علم کا ملان اور اس کے شعبے کی جانچ
 * سرور پر ہوتی ہے (یہاں صرف شکل جانچی جاتی ہے)۔
 */
export function validateIncomeImportRow(
  fields: string[],
  rowNumber: number,
  allowedSections: Set<SectionId>,
  today: string,
  closedMonths: Set<string>,
): { row: IncomeImportRow } | { errorKey: FinanceRowErrorKey } {
  const at = (name: (typeof INCOME_IMPORT_HEADERS)[number]) =>
    clean(fields[INCOME_IMPORT_HEADERS.indexOf(name)], 500);

  const type = matchIncomeType(at("type"));
  if (!type) return { errorKey: "fin_import.err.type_invalid" };

  const name = clean(at("name"), 100);
  const registrationNumber = normalizeDigits(
    clean(at("registration_number"), 20),
  );
  if (type === "fee") {
    if (!name && !registrationNumber)
      return { errorKey: "fin_import.err.name_required" };
  } else if (!name) {
    return { errorKey: "fin_import.err.name_required" };
  }

  let feeMonth = "";
  if (type === "fee") {
    const rawMonth = at("fee_month");
    if (!rawMonth) return { errorKey: "fin_import.err.fee_month_required" };
    const m = normalizeFeeMonth(rawMonth);
    if (!m) return { errorKey: "fin_import.err.fee_month_invalid" };
    feeMonth = m;
  }

  const amount = validAmount(at("amount"));
  if (amount === null) return { errorKey: "fin_import.err.amount_invalid" };

  const date = normalizeDate(at("date"));
  if (!date) return { errorKey: "fin_import.err.date_invalid" };
  if (date > today) return { errorKey: "fin_import.err.date_future" };

  // بند مہینہ: تاریخ والا مہینہ بھی، فیس والا مہینہ بھی
  if (closedMonths.has(date.slice(0, 7)))
    return { errorKey: "fin_import.err.closed_month" };
  if (feeMonth && closedMonths.has(feeMonth))
    return { errorKey: "fin_import.err.closed_month" };

  const section = matchSection(at("section"));
  if (section === null) return { errorKey: "fin_import.err.section_invalid" };
  if (type !== "fee") {
    // فنڈز میں شعبہ لازم ہے جیسے دستی فارم میں؛ خالی ہو تو
    // اجازت والا واحد شعبہ، ورنہ بنات (نظام کی طے شدہ شکل)
    const resolved: SectionId =
      section !== ""
        ? section
        : allowedSections.size === 1
          ? [...allowedSections][0]
          : "banat";
    if (!allowedSections.has(resolved))
      return { errorKey: "fin_import.err.section_denied" };
    const paymentMethod = matchPaymentMethod(at("payment_method"));
    if (!paymentMethod) return { errorKey: "fin_import.err.method_invalid" };
    return {
      row: {
        row: rowNumber,
        type,
        name,
        registrationNumber: "",
        feeMonth: "",
        amount,
        date,
        section: resolved,
        paymentMethod,
        note: clean(at("note"), 500),
      },
    };
  }

  const paymentMethod = matchPaymentMethod(at("payment_method"));
  if (!paymentMethod) return { errorKey: "fin_import.err.method_invalid" };
  return {
    row: {
      row: rowNumber,
      type,
      name,
      registrationNumber,
      feeMonth,
      amount,
      date,
      section,
      paymentMethod,
      note: clean(at("note"), 500),
    },
  };
}

/** اخراجات کی ایک قطار کی جانچ — دستی اندراج والے اصول */
export function validateExpenseImportRow(
  fields: string[],
  rowNumber: number,
  allowedSections: Set<SectionId>,
  today: string,
  closedMonths: Set<string>,
): { row: ExpenseImportRow } | { errorKey: FinanceRowErrorKey } {
  const at = (name: (typeof EXPENSE_IMPORT_HEADERS)[number]) =>
    clean(fields[EXPENSE_IMPORT_HEADERS.indexOf(name)], 500);

  const date = normalizeDate(at("date"));
  if (!date) return { errorKey: "fin_import.err.date_invalid" };
  if (date > today) return { errorKey: "fin_import.err.date_future" };
  if (closedMonths.has(date.slice(0, 7)))
    return { errorKey: "fin_import.err.closed_month" };

  const category = matchExpenseCategory(at("category"));
  if (!category) return { errorKey: "fin_import.err.category_invalid" };

  const title = clean(at("title"), 200);
  if (!title) return { errorKey: "fin_import.err.title_required" };

  const amount = validAmount(at("amount"));
  if (amount === null) return { errorKey: "fin_import.err.amount_invalid" };

  const sectionRaw = matchSection(at("section"));
  if (sectionRaw === null)
    return { errorKey: "fin_import.err.section_invalid" };
  const section: SectionId =
    sectionRaw !== ""
      ? sectionRaw
      : allowedSections.size === 1
        ? [...allowedSections][0]
        : "banat";
  if (!allowedSections.has(section))
    return { errorKey: "fin_import.err.section_denied" };

  const paymentMethod = matchPaymentMethod(at("payment_method"));
  if (!paymentMethod) return { errorKey: "fin_import.err.method_invalid" };

  return {
    row: {
      row: rowNumber,
      date,
      category,
      title,
      amount,
      section,
      paymentMethod,
      note: clean(at("note"), 500),
    },
  };
}

/* ---------- دہراؤ کی پہچان ---------- */

/**
 * آمدنی دہراؤ: قسم + تاریخ + رقم + نام/طالب علم (+ فیس کا مہینہ)۔
 * موجودہ ریکارڈ اور نئی قطار دونوں اسی سے گزریں تو موازنہ درست رہتا ہے۔
 */
export function incomeDuplicateKey(parts: {
  type: string;
  date: string;
  amount: number;
  name: string;
  feeMonth?: string;
}): string {
  return [
    parts.type,
    parts.date,
    String(parts.amount),
    fold(parts.name),
    parts.feeMonth ?? "",
  ].join("|");
}

/** اخراجات دہراؤ: تاریخ + رقم + عنوان + مد */
export function expenseDuplicateKey(parts: {
  date: string;
  amount: number;
  title: string;
  category: string;
}): string {
  return [
    parts.date,
    String(parts.amount),
    fold(parts.title),
    parts.category,
  ].join("|");
}

/** سرخی کی جانچ — کالم وہی ترتیب، آخری اختیاری کالم چھوڑے جا سکتے ہیں */
export function financeHeaderOk(
  header: string[],
  expected: readonly string[],
  minHeaders: number,
): boolean {
  const normalized = header.map((h) =>
    h.trim().toLowerCase().replace(/[\s-]+/g, "_"),
  );
  return (
    normalized.length >= minHeaders &&
    normalized.length <= expected.length &&
    expected.slice(0, normalized.length).every((h, i) => normalized[i] === h)
  );
}
