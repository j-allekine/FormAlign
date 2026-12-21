import { dateValue, formatDate, months, recordName, timeValue } from "./certificateValues";
import rules from "./assets/fetal-death-inputs.json";
import type { CertificateDefaults, Values } from "./model";

export const fetalChoices: Record<string, string[]> = rules.choices;
export const fetalNumbers: Record<string, number> = rules.numbers;
export const fetalOtherFields: Record<string, string> = rules.otherFields;
export const fetalDateFields = new Set(rules.dates);

export function isMultipleDelivery(type: string | undefined) {
  return Boolean(type && type.trim() && type.trim().toLowerCase() !== "single");
}

export function validateFetalValues(values: Values) {
  const errors: string[] = [];
  for (const key of fetalDateFields) {
    if (values[key]?.trim() && !dateValue(values[key])) errors.push("Enter a valid date for " + key.replaceAll("_", " ") + ".");
  }
  if (values.fetal_death_time?.trim() && !timeValue(values.fetal_death_time)) errors.push("Enter a valid fetal death time.");
  for (const [key, max] of Object.entries(fetalNumbers)) {
    const value = values[key]?.trim();
    if (value && (!/^\d+$/.test(value) || Number(value) > max)) {
      errors.push("Enter a whole number from 0 to " + max + " for " + key.replaceAll("_", " ") + ".");
    }
  }
  for (const [key, choices] of Object.entries(fetalChoices)) {
    const value = values[key]?.trim();
    if (value && !choices.some((choice) => choice.toLowerCase() === value.toLowerCase())) {
      errors.push("Choose a valid option for " + key.replaceAll("_", " ") + ".");
    }
  }
  for (const [key, detail] of Object.entries(fetalOtherFields)) {
    if (values[key]?.trim().toLowerCase() === "other" && !values[detail]?.trim()) {
      errors.push("Specify the other option for " + key.replaceAll("_", " ") + ".");
    }
  }
  return errors;
}

export function fetalPrintValues(values: Values): Values {
  const output = { ...values };
  for (const key of fetalDateFields) {
    if (!(key in values)) continue;
    if (key === "date_of_delivery" || key === "parents_marriage_date") {
      const prefix = key === "date_of_delivery" ? "delivery" : "parents_marriage";
      const [year, month, day] = dateValue(values[key]).split("-");
      output[prefix + "_day"] = day ?? "";
      output[prefix + "_month"] = months[Number(month) - 1] ?? "";
      output[prefix + "_year"] = year ?? "";
    } else {
      output[key] = formatDate(key, values[key]);
    }
  }
  const time = timeValue(values.fetal_death_time);
  if (time) {
    const [hour, minutes] = time.split(":");
    output.fetal_death_time = (Number(hour) % 12 || 12) + ":" + minutes + (Number(hour) < 12 ? " AM" : " PM");
  }
  for (const [key, detail] of Object.entries(fetalOtherFields)) {
    if (values[key]?.trim().toLowerCase() === "other") output[key] = values[detail] ?? "";
    delete output[detail];
  }
  if (values.delivery_type && !isMultipleDelivery(values.delivery_type)) output.fetus_multiple_delivery_order = "";

  delete output.fetus_died_during_labor_mark;
  delete output.fetus_died_unknown_mark;
  delete output.attendant_did_not_attend_mark;
  const timing = values.fetus_died_timing?.trim().toLowerCase();
  output.fetus_died_timing = timing === "before labor" || timing === "x" ? "X" : "";
  if (timing === "during labor or delivery") output.fetus_died_during_labor_mark = "X";
  if (timing === "unknown") output.fetus_died_unknown_mark = "X";
  const attendance = values.attendant_attended_death?.trim().toLowerCase();
  output.attendant_attended_death = attendance === "attended" || attendance === "x" ? "X" : "";
  if (attendance === "did not attend") output.attendant_did_not_attend_mark = "X";
  return output;
}

export function newFetalValues(defaults: CertificateDefaults, today: string): Values {
  return {
    province: defaults.province, city_municipality: defaults.city_municipality,
    delivery_place_address: defaults.delivery_place_address,
    delivery_place_city_municipality: defaults.delivery_place_city_municipality,
    delivery_place_province: defaults.delivery_place_province,
    attendant_name: defaults.fetal_attendant_name, attendant_title: defaults.fetal_attendant_title,
    attendant_address: defaults.fetal_attendant_address, reviewer_name: defaults.fetal_reviewer_name,
    preparer_name: defaults.preparer_name, preparer_title: defaults.preparer_title,
    registrar_name: defaults.registrar_name, registrar_title: defaults.registrar_title,
    reviewer_date: today, preparer_date: today, registrar_date: today,
  };
}

export function fetalRecordName(values: Values, mother = false) {
  const prefix = mother ? "mother_maiden_" : "fetus_";
  const name = {
    first_name: values[prefix + "first_name"] ?? "",
    middle_name: values[prefix + "middle_name"] ?? "",
    last_name: values[prefix + "last_name"] ?? "",
  };
  return Object.values(name).some((part) => part.trim()) ? recordName(name) : "";
}
