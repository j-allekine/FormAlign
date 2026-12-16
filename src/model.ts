import { invoke, isTauri } from "@tauri-apps/api/core";
import { z } from "zod";
import source from "./assets/death-certificate.v1.json";

const valuesSchema = z.record(z.string(), z.string().max(1000));
export type Values = z.infer<typeof valuesSchema>;
export interface Certificate {
  id: number;
  values: Values;
  updatedAt: string;
}

interface Layout {
  font_size_pt: number;
  alignment: string;
  anchor_x_pt: number;
  baseline_y_pt: number;
  usable_width_pt: number;
  line_spacing_pt?: number;
  name_bounds_x_pt?: number[];
}

export interface Field {
  id: string;
  label: string;
  section: string;
  type: string;
  print_layout?: Layout;
  printable: boolean;
}

export const fields: Field[] = source.fields.filter((field) => field.printable);
export const page = source.pages[0];
export const desktop = isTauri();
export const templateVersion = "death-certificate-front-v1";

export const sample: Values = {
  province: "Sample Province", city_municipality: "Sample Municipality", registry_number: "TEST-001",
  first_name: "Sample", middle_name: "Mendoza", last_name: "Person", sex: "Male",
  death_date: "16 December 2026", birth_day: "12", birth_month: "March", birth_year: "1984",
  age_years: "42", death_place: "Sample District Hospital, Barangay One, Sample Town",
  civil_status: "Single", religion: "Roman Catholic", citizenship: "Filipino",
  residence: "12 Sample Street, Barangay One,\nSample Municipality, Philippines",
  cause_immediate: "Sample Cause A", interval_immediate: "2 hours", attendant_hospital: "X",
  attended_from: "12/15/26", attended_to: "12/16/26", certifier_attended: "X",
  death_time: "8:15 AM", certifier_name: "A. Sample", certifier_title: "Medical Officer",
  certifier_date: "12/16/2026", preparer_name: "B. Sample", preparer_date: "12/16/2026",
};

export function listCertificates() {
  return invoke<Certificate[]>("list_certificates");
}

export function saveCertificate(id: number | null, values: Values) {
  return invoke<Certificate>("save_certificate", { id, values: valuesSchema.parse(values), templateVersion });
}

export function loadFont() {
  return invoke<number[]>("load_print_font").then((bytes) => Uint8Array.from(bytes));
}

export function savePdf(bytes: Uint8Array) {
  return invoke<boolean>("save_pdf", { bytes: Array.from(bytes) });
}
