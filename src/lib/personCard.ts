/**
 * استاد / عملے کے شناختی کارڈ کا ڈیٹا (14-12-2026)
 * ایک کارڈ والا صفحہ اور سب کے کارڈ والا صفحہ — دونوں یہی استعمال
 * کرتے ہیں۔ تنخواہ اور شناختی کارڈ نمبر کارڈ پر کبھی نہیں آتا۔
 */
import { t, type Lang } from "@/i18n/dictionary";
import type { PersonIdCardData } from "@/components/PersonIdCard";
import type { CardImageData } from "@/app/departments/idcards/[id]/SaveImageButton";
import type { DepartmentId, SectionId } from "@/lib/students";
import { urduDateFromDate } from "@/lib/urduFormat";

export interface PersonForCard {
  name: string;
  father_name: string;
  phone: string | null;
  department: DepartmentId;
  section: SectionId;
  position: string | null;
  joining_date: string;
}

export function formatCardDate(value: string | null): string {
  if (!value) return "—";
  return urduDateFromDate(new Date(value));
}

export function buildPersonCard(args: {
  lang: Lang;
  kind: "teacher" | "staff";
  person: PersonForCard;
  madrasaName: string;
  madrasaAddress: string | null;
  photoUrl: string | null;
  issueDate: string;
}): { screen: PersonIdCardData; image: CardImageData } {
  const { lang, kind, person } = args;
  const title = t(
    lang,
    kind === "teacher" ? "idcard.teacher_title" : "idcard.staff_title",
  );
  const rows: [string, string][] = [
    [t(lang, "col.father"), person.father_name],
    [t(lang, "col.position"), person.position ?? "—"],
    [
      t(lang, "col.dept"),
      `${t(lang, "dept." + person.department)} — ${t(lang, "section." + person.section)}`,
    ],
    [t(lang, "teacher.detail.joining"), formatCardDate(person.joining_date)],
    [t(lang, "col.phone"), person.phone ?? "—"],
  ];
  const footLabel = t(lang, "col.position");
  const footValue = person.position ?? "—";
  const screen: PersonIdCardData = {
    madrasaName: args.madrasaName,
    madrasaAddress: args.madrasaAddress,
    photoUrl: args.photoUrl,
    name: person.name,
    title,
    rows,
    footLabel,
    footValue,
    issueDate: args.issueDate,
  };
  const image: CardImageData = {
    madrasaName: args.madrasaName,
    madrasaAddress: args.madrasaAddress,
    photoUrl: args.photoUrl,
    name: person.name,
    fatherName: person.father_name,
    registrationNumber: footValue,
    departmentLabel: "",
    sectionLabel: "",
    className: "",
    dateOfBirth: "",
    guardianPhone: person.phone ?? "—",
    issueDate: args.issueDate,
    title,
    rows,
    footLabel,
    footValue,
    fileName: `id-card-${kind}-${person.name}.png`,
  };
  return { screen, image };
}
