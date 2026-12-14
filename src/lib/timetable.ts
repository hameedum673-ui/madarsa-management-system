/** ٹائم ٹیبل کی شکل (14-12-2026) */

export interface TimetablePeriod {
  label: string;
  from: string;
  to: string;
  isBreak?: boolean;
}

export interface TimetableCell {
  teacher: string;
  book: string;
}

export interface TimetableData {
  periods: TimetablePeriod[];
  classes: string[];
  /** کلید: "گھنٹہ_درجہ" مثلاً "0_2" */
  cells: Record<string, TimetableCell>;
}

export interface Timetable {
  id: string;
  madrasa_id: string;
  name: string;
  data: TimetableData;
  created_at: string;
  updated_at: string;
}

export function defaultTimetableData(classes: string[]): TimetableData {
  const times: [string, string][] = [
    ["08:00", "08:40"],
    ["08:40", "09:15"],
    ["09:15", "09:50"],
    ["09:50", "10:25"],
    ["10:45", "11:20"],
    ["11:20", "11:55"],
    ["11:55", "12:30"],
  ];
  const labels = ["پہلا", "دوسرا", "تیسرا", "چوتھا", "پانچواں", "چھٹا", "ساتواں"];
  const periods: TimetablePeriod[] = [];
  times.forEach(([from, to], i) => {
    if (i === 4) {
      periods.push({ label: "وقفہ", from: "10:25", to: "10:45", isBreak: true });
    }
    periods.push({ label: labels[i], from, to });
  });
  return { periods, classes, cells: {} };
}
