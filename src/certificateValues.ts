import type { Values } from "./model";

export const months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const dayMs = 86_400_000;
const two = (number: number) => String(number).padStart(2, "0");

function utcDate(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

function asDate(year: number, month: number, day: number) {
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const date = utcDate(year, month, day);
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? [String(year).padStart(4, "0"), two(month), two(day)].join("-")
    : "";
}

export function dateValue(raw = "") {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (iso) return asDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const spelled = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(raw.trim());
  if (spelled) {
    const month = months.findIndex((name) => name.toLowerCase() === spelled[2].toLowerCase()) + 1;
    return asDate(Number(spelled[3]), month, Number(spelled[1]));
  }
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw.trim());
  if (slash && Number(slash[2]) > 12) {
    return asDate(Number(slash[3]), Number(slash[1]), Number(slash[2]));
  }
  return "";
}

export function birthDate(values: Values) {
  if ("birth_date" in values) return dateValue(values.birth_date);
  const monthText = values.birth_month?.trim() ?? "";
  const month = /^\d{1,2}$/.test(monthText) ? Number(monthText)
    : months.findIndex((name) => name.toLowerCase() === monthText.toLowerCase()) + 1;
  return /^\d{4}$/.test(values.birth_year ?? "")
    ? asDate(Number(values.birth_year), month, Number(values.birth_day))
    : "";
}

export function timeValue(raw = "") {
  const time = /^(\d{2}):(\d{2})$/.exec(raw.trim());
  if (time && Number(time[1]) < 24 && Number(time[2]) < 60) return time[0];
  const clock = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(raw.trim());
  if (!clock || Number(clock[1]) < 1 || Number(clock[1]) > 12 || Number(clock[2]) >= 60) return "";
  return two(Number(clock[1]) % 12 + (clock[3].toUpperCase() === "PM" ? 12 : 0)) + ":" + clock[2];
}

export const dateFields = [
  "death_date", "attended_from", "attended_to", "certifier_date", "review_date",
  "burial_permit_date", "transfer_permit_date", "informant_date", "preparer_date",
  "registrar_date",
];

const dateLabels: Record<string, string> = {
  death_date: "Date of death", attended_from: "Attendance start date", attended_to: "Attendance end date",
  certifier_date: "Attendant certification date", review_date: "Date", burial_permit_date: "Burial or cremation permit date",
  transfer_permit_date: "Transfer permit date", informant_date: "Informant date", preparer_date: "Preparation date",
  registrar_date: "Civil registrar date",
};

export function validateCertificate(values: Values) {
  const errors: string[] = [];
  for (const id of dateFields) {
    const key = "date_" + id;
    const value = values[key]?.trim();
    if (value && !dateValue(value)) errors.push(`${dateLabels[id]} must be a valid date.`);
  }
  if (!("date_death_date" in values) && values.death_date?.trim() && !dateValue(values.death_date)) {
    errors.push("Date of death must be a valid date.");
  }
  if (values.birth_date?.trim() && !dateValue(values.birth_date)) errors.push("Date of birth must be a valid date.");
  if (!("birth_date" in values) && [values.birth_day, values.birth_month, values.birth_year].some((part) => part?.trim())) {
    if (!birthDate(values)) errors.push("Complete the date of birth with a valid day, month, and year.");
  }
  for (const [key, raw, label] of [["time_death_time", values.time_death_time, "Time of death"], ["death_time", values.death_time, "Time of death"]] as const) {
    if ((key === "death_time" && "time_death_time" in values) || !raw?.trim()) continue;
    if (!timeValue(raw)) errors.push(`${label} must be a valid time.`);
  }

  const death = dateValue(values.date_death_date ?? values.death_date);
  const birth = birthDate(values);
  if (death && birth && birth > death) errors.push("Date of birth cannot be after date of death.");

  const band = values.age_band;
  if (band && !["auto", "years", "months", "hours", "recorded"].includes(band)) {
    errors.push("Choose a valid age entry method.");
  }
  const ageLimits: Record<(typeof ageKeys)[number], number> = {
    age_years: 999, age_months: 11, age_days: 31, age_hours: 23, age_minutes_seconds: 59,
  };
  for (const key of ageKeys) {
    const value = values[key]?.trim();
    if (value && (!/^\d+$/.test(value) || Number(value) > ageLimits[key])) {
      errors.push(`${key.replaceAll("_", " ")} must be a whole number within its allowed range.`);
    }
  }
  if (values.age_subhour_unit && !["M", "S"].includes(values.age_subhour_unit)) {
    errors.push("Choose minutes or seconds for the age unit.");
  }
  if (band === "hours" && values.age_minutes_seconds?.trim() && !values.age_subhour_unit) {
    errors.push("Choose whether the sub-hour age is in minutes or seconds.");
  }
  return [...new Set(errors)];
}

export function formatDate(id: string, value: string) {
  const iso = dateValue(value);
  if (!iso) return "";
  const [year, month, day] = iso.split("-");
  if (id === "death_date") return Number(day) + " " + months[Number(month) - 1] + " " + year;
  return month + "/" + day + "/" + (id.startsWith("attended_") ? year.slice(2) : year);
}

export function deathDateLabel(values: Values) {
  return "date_death_date" in values ? formatDate("death_date", values.date_death_date) : values.death_date ?? "";
}

export const ageKeys = ["age_years", "age_months", "age_days", "age_hours", "age_minutes_seconds"] as const;
export type AgeBand = "years" | "months" | "hours";

export function ageFromDates(values: Values) {
  const birth = birthDate(values);
  const death = dateValue(values.date_death_date ?? values.death_date);
  if (!birth || !death || birth > death) return undefined;
  const [by, bm, bd] = birth.split("-").map(Number);
  const [dy, dm, dd] = death.split("-").map(Number);
  const deathDay = utcDate(dy, dm, dd).getTime();
  const totalDays = (deathDay - utcDate(by, bm, bd).getTime()) / dayMs;
  let completedMonths = (dy - by) * 12 + dm - bm;
  function anniversary(count: number) {
    const index = bm - 1 + count;
    const year = by + Math.floor(index / 12);
    const month = index % 12 + 1;
    const end = utcDate(year, month + 1, 0).getUTCDate();
    return utcDate(year, month, Math.min(bd, end)).getTime();
  }
  if (anniversary(completedMonths) > deathDay) completedMonths--;
  return {
    years: Math.floor(completedMonths / 12),
    months: completedMonths % 12,
    days: (deathDay - anniversary(completedMonths)) / dayMs,
    totalDays,
  };
}

export function ageBand(values: Values): AgeBand | undefined {
  switch (values.age_band) {
    case "years": case "months": case "hours": return values.age_band;
    case "auto": {
      const age = ageFromDates(values);
      return age && (age.years > 0 ? "years" : age.totalDays === 0 ? "hours" : "months");
    }
    default:
      if (values.age_years) return "years";
      if (values.age_months || values.age_days) return "months";
      if (values.age_hours || values.age_minutes_seconds) return "hours";
      return undefined;
  }
}

export const parentNameFields = ["first_name", "middle_name", "last_name"] as const;

export function capitalizeWords(value: string) {
  return value.replace(/(^|[\s'-])(\p{L})/gu, (_match, separator: string, letter: string) =>
    separator + letter.toLocaleUpperCase());
}

export function printValues(values: Values): Values {
  const result = { ...values };
  const attendantAddress = ("attendant_address" in values
    ? values.attendant_address
    : [values.certifier_address, values.certifier_address_line_2].filter(Boolean).join(" ")
  )?.trim().replace(/\s+/g, " ") ?? "";
  result.attendant_address = attendantAddress;
  result.certifier_address = attendantAddress;
  result.certifier_address_line_2 = "";
  if (values.attendant_other !== "X") result.attendant_other_detail = "";
  for (const id of dateFields) {
    if (("date_" + id) in values) result[id] = formatDate(id, values["date_" + id]);
  }
  if ("birth_date" in values) {
    const birth = birthDate(values);
    const [year, month, day] = birth.split("-");
    result.birth_day = birth ? String(Number(day)) : "";
    const monthName = birth ? months[Number(month) - 1] : "";
    result.birth_month = monthName;
    result.birth_year = birth ? year : "";
  }
  if ("time_death_time" in values) {
    const time = timeValue(values.time_death_time);
    const [hour, minute] = time.split(":");
    result.death_time = time ? (Number(hour) % 12 || 12) + ":" + minute + (Number(hour) < 12 ? " AM" : " PM") : "";
  }
  for (const parent of ["father", "mother"]) {
    const parts = parentNameFields.map((part) => values[parent + "_" + part]?.trim()).filter(Boolean);
    if (parts.length) result[parent === "father" ? "father_name" : "mother_maiden_name"] = parts.join(" ");
  }

  if (values.age_band) {
    const band = ageBand(values);
    const age = ageFromDates(values);
    for (const key of ageKeys) result[key] = "";
    if (band === "years") {
      result.age_years = values.age_band === "auto" && age ? String(age.years) : values.age_years ?? "";
    } else if (band === "months") {
      result.age_months = values.age_band === "auto" && age ? String(age.months) : values.age_months ?? "";
      result.age_days = values.age_band === "auto" && age ? String(age.days) : values.age_days ?? "";
    } else if (band === "hours") {
      result.age_hours = values.age_hours ?? "";
      const amount = values.age_minutes_seconds ?? "";
      const unit = values.age_subhour_unit;
      result.age_minutes_seconds = amount && (unit === "M" || unit === "S") ? amount + unit : amount;
    }
  }
  return result;
}

export function ageLabel(values: Values) {
  const age = printValues(values);
  const band = ageBand(values);
  if (band === "years") {
    return age.age_years ? age.age_years + (Number(age.age_years) === 1 ? " year" : " years") : "—";
  }
  const parts: string[] = [];
  if (band === "months") {
    if (age.age_months) parts.push(age.age_months + " mo");
    if (age.age_days) parts.push(age.age_days + (Number(age.age_days) === 1 ? " day" : " days"));
  } else if (band === "hours") {
    if (age.age_hours) parts.push(age.age_hours + " hr");
    if (age.age_minutes_seconds) {
      const amount = age.age_minutes_seconds;
      const unit = values.age_subhour_unit;
      if (unit === "M" || unit === "S") {
        parts.push(amount.slice(0, -1) + (unit === "M" ? " min" : " sec"));
      } else {
        parts.push(amount + " min/sec");
      }
    }
  }
  return parts.join(" ") || "—";
}

function displayNamePart(value = "") {
  const text = value.trim().replace(/\s+/g, " ");
  return text === text.toUpperCase()
    ? text.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (letter) => letter.toUpperCase())
    : text;
}

export function recordName(values: Values) {
  const last = displayNamePart(values.last_name);
  const first = displayNamePart(values.first_name);
  const middle = (values.middle_name ?? "").trim().split(/\s+/).filter(Boolean)
    .map((part) => Array.from(part)[0].toUpperCase() + ".").join(" ");
  const given = [first, middle].filter(Boolean).join(" ");
  return last && given ? last + ", " + given : last || given || "Untitled certificate";
}

export function recordDeathDate(values: Values) {
  const raw = values.date_death_date ?? values.death_date ?? "";
  const iso = dateValue(raw);
  if (!iso) return raw || "—";
  const [year, month, day] = iso.split("-");
  return month + "/" + day + "/" + year;
}
