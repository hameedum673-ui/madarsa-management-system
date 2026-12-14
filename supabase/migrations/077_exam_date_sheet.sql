-- امتحان کی ڈیٹ شیٹ (14-12-2026)
-- ہر مضمون کی تاریخ و وقت اسی امتحان کے ریکارڈ میں رہتا ہے۔
alter table public.exams
  add column if not exists date_sheet jsonb;
