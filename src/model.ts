import { invoke, isTauri } from "@tauri-apps/api/core";
import { z } from "zod";
import { validateCertificate } from "./certificateValues";
import source from "./assets/death-certificate.v1.json";

const valuesSchema = z.record(z.string(), z.string().max(1000));
export type Values = z.infer<typeof valuesSchema>;

function trimFields<T extends object>(fields: T): T {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value])) as T;
}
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
  province: "Sample Province", city_municipality: "Sample Municipality",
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
  const normalized = valuesSchema.parse(trimFields(values));
  const errors = validateCertificate(normalized);
  if (errors.length) throw new Error(errors.join(" "));
  return invoke<Certificate>("save_certificate", { id, values: normalized, templateVersion });
}

export function loadFont() {
  return invoke<number[]>("load_print_font").then((bytes) => Uint8Array.from(bytes));
}

export function savePdf(bytes: Uint8Array) {
  return invoke<boolean>("save_pdf", { bytes: Array.from(bytes) });
}

export interface CertificateDefaults {
  province: string;
  city_municipality: string;
  death_place: string;
  preparer_name: string;
  preparer_title: string;
  registrar_name: string;
  registrar_title: string;
  attendant_name: string;
  attendant_address: string;
  certifier_title: string;
}

export interface Doctor {
  id: number;
  name: string;
}

export const emptyDefaults: CertificateDefaults = {
  province: "", city_municipality: "", death_place: "", preparer_name: "", preparer_title: "",
  registrar_name: "", registrar_title: "",
  attendant_name: "", attendant_address: "", certifier_title: "Attending Physician",
};

export function loadDefaults() {
  return invoke<CertificateDefaults>("load_defaults");
}

export function saveDefaults(defaults: CertificateDefaults) {
  return invoke<CertificateDefaults>("save_defaults", { defaults: trimFields(defaults) });
}

export function listDoctors() {
  return invoke<Doctor[]>("list_doctors");
}

export function saveDoctor(id: number | null, name: string) {
  return invoke<Doctor>("save_doctor", { id, name: name.trim() });
}

export function deleteDoctor(id: number) {
  return invoke<void>("delete_doctor", { id });
}

export function printCertificate(lines: import("./print").Placement[]) {
  return invoke<void>("open_print_window", { lines });
}

export function deleteCertificate(id: number) {
  return invoke<void>("delete_certificate", { id });
}
