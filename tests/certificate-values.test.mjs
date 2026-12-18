import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/certificateValues.ts", import.meta.url), "utf8");
const javascript = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const values = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

test("date parsing rejects impossible dates and handles leap years", () => {
  assert.equal(values.dateValue("2000-02-29"), "2000-02-29");
  assert.equal(values.dateValue("1900-02-29"), "");
  assert.equal(values.dateValue("2026-02-29"), "");
  assert.equal(values.dateValue("2024-04-31"), "");
});

test("time parsing validates 24-hour and 12-hour clocks", () => {
  assert.equal(values.timeValue("00:00"), "00:00");
  assert.equal(values.timeValue("23:59"), "23:59");
  assert.equal(values.timeValue("12:00 AM"), "00:00");
  assert.equal(values.timeValue("12:30 PM"), "12:30");
  assert.equal(values.timeValue("24:00"), "");
  assert.equal(values.timeValue("8:60 PM"), "");
});

test("birth and death validation catches impossible ordering and bad stored values", () => {
  assert.match(values.validateCertificate({ date_death_date: "2026-01-01", birth_date: "2026-01-02" }).join(" "), /cannot be after/);
  assert.match(values.validateCertificate({ date_death_date: "2026-02-30" }).join(" "), /Date of death/);
  assert.match(values.validateCertificate({ time_death_time: "25:00" }).join(" "), /Time of death/);
  assert.deepEqual(values.validateCertificate({ date_death_date: "2026-02-28", birth_date: "2000-02-29", time_death_time: "08:15" }), []);
});

test("age calculation handles month ends and honors category limits", () => {
  const age = values.ageFromDates({ birth_date: "2023-01-31", date_death_date: "2023-02-28" });
  assert.equal(age.years, 0);
  assert.equal(age.months, 1);
  assert.equal(age.days, 0);
  assert.match(values.validateCertificate({ age_band: "months", age_months: "12" }).join(" "), /age months/);
  assert.match(values.validateCertificate({ age_band: "hours", age_hours: "24" }).join(" "), /age hours/);
  assert.match(values.validateCertificate({ age_band: "hours", age_minutes_seconds: "15" }).join(" "), /Choose whether/);
});

test("print values use a full birth month and keep name capitalization", () => {
  const printed = values.printValues({ birth_date: "1984-03-12", date_death_date: "2026-12-16" });
  assert.equal(printed.birth_month, "March");
  assert.equal(printed.death_date, "16 December 2026");
  assert.equal(values.capitalizeWords("jay-lloyd o'brien"), "Jay-Lloyd O'Brien");
});
