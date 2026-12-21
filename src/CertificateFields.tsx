import { useId } from "react";
import { ageBand, ageFromDates, ageKeys, birthDate, capitalizeWords, parentNameFields } from "./certificateValues";
import { Picker, SearchableSelect, type ChoiceOption } from "./FieldControls";
import { fields, type Field, type Values } from "./model";

export interface FieldGroup {
  title: string;
  sections: string[];
}

type Change = (key: string, value: string) => void;
const thirds = new Set([
  "first_name", "middle_name", "last_name", "sex", "civil_status", "religion", "citizenship", "occupation",
  "preparer_name", "preparer_title", "preparer_date",
]);
const full = new Set([
  "death_place", "residence", "other_conditions", "attendant_other_detail", "certifier_address",
  "corpse_disposal", "cemetery_name_address",
]);

const dropdowns: Record<string, { options: string[]; other?: boolean }> = {
  civil_status: { options: ["Single", "Married", "Widow", "Widower", "Annulled", "Divorced"] },
  citizenship: { options: ["Filipino", "American", "Australian", "British", "Canadian", "Chinese", "French", "German", "Indian", "Indonesian", "Japanese", "Korean", "Malaysian", "New Zealander", "Singaporean", "Spanish", "Taiwanese", "Thai", "Vietnamese"], other: true },
  religion: { options: ["Roman Catholic", "Islam", "Iglesia ni Cristo", "Protestant", "Evangelical", "Seventh-day Adventist", "Buddhist", "Hindu", "None", "Unknown"], other: true },
  corpse_disposal: { options: ["Burial", "Cremation"], other: true },
  external_manner: { options: ["Homicide", "Suicide", "Accident", "Legal intervention"], other: true },
};

function optionsFor(labels: string[]): ChoiceOption[] {
  return labels.map((label) => ({ value: label, label }));
}

export function RadioChoices({ label, options, value, onChange, className = "" }: {
  label: string;
  options: ChoiceOption[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const id = useId();
  return <fieldset className={"radioField " + className}>
    <legend>{label}</legend>
    <div className="radioChoices">
      {options.map((option) => <label key={option.value} className="radioChoice">
        <input type="radio" name={id} value={option.value}
          checked={option.value.toLowerCase() === value.toLowerCase()}
          onChange={() => onChange(option.value)} />
        {option.label}
      </label>)}
    </div>
    {value && <button type="button" className="clearField" onClick={() => onChange("")}>Clear <span className="sr-only">{label}</span></button>}
  </fieldset>;
}

export function ListedField({ field, value, onChange, width, optionsKey = field.id }: {
  field: Field; value: string; onChange: Change; width: string; optionsKey?: string;
}) {
  const config = dropdowns[optionsKey];
  const matched = config.options.find((item) => item.toLowerCase() === value.toLowerCase());
  const custom = Boolean(config.other && value && !matched);
  const options = optionsFor(config.options);
  if (config.other) options.push({ value: "Other", label: "Other" });
  if (value && !matched && !config.other) options.push({ value, label: value });
  return <div className={"listedField " + width}>
    <SearchableSelect label={field.label} options={[{ value: "", label: "None selected" }, ...options]}
      value={custom ? "Other" : matched ?? value} onChange={(next) => onChange(field.id, next)} />
    {custom && <label className="field">Specify {field.label.toLowerCase()}
      <input maxLength={1000} value={value === "Other" ? "" : value}
        onChange={(event) => onChange(field.id, event.target.value || "Other")}
        onBlur={(event) => onChange(field.id, capitalizeWords(event.currentTarget.value.trim() || "Other"))} />
    </label>}
  </div>;
}

function ParentFields({ parent, values, onChange }: { parent: "father" | "mother"; values: Values; onChange: Change }) {
  const label = parent === "father" ? "Father’s" : "Mother’s";
  const legacyKey = parent === "father" ? "father_name" : "mother_maiden_name";
  const oldName = values[legacyKey];
  return <>
    {oldName && <div className="fieldFull legacyName">
      <span>Previously saved {label.toLowerCase()} full name: {oldName}</span>
      <button type="button" className="clearField" onClick={() => onChange(legacyKey, "")}>Clear saved name</button>
      <span className="small">Enter name parts to use them in place of the saved full name.</span>
    </div>}
    {parentNameFields.map((part, index) => {
      const key = parent + "_" + part;
      const partLabel = ["first name", "middle name", parent === "mother" ? "maiden last name" : "last name"][index];
      return <label key={key} className="field fieldThird">{label} {partLabel}
        <input maxLength={1000} value={values[key] ?? ""} onChange={(event) => onChange(key, event.target.value)}
          onBlur={(event) => onChange(key, capitalizeWords(event.currentTarget.value.trim()))} />
      </label>;
    })}
  </>;
}

function AgeFields({ values, onChange }: { values: Values; onChange: Change }) {
  const band = ageBand(values);
  const auto = values.age_band === "auto";
  const estimate = ageFromDates(values);
  const useRecorded = !values.age_band && ageKeys.some((key) => values[key]);
  const showInfantNote = band === "hours" ||
    (band === "months" && (auto ? estimate !== undefined && estimate.totalDays <= 7
      : values.age_months === "0" && /^\d+$/.test(values.age_days ?? "") && Number(values.age_days) <= 7));

  function numberField(key: typeof ageKeys[number], label: string, max: number, calculated?: number) {
    return <label className="field fieldThird" key={key}>{label}
      <input type="number" inputMode="numeric" min="0" max={max} step="1"
        value={calculated === undefined ? values[key] ?? "" : String(calculated)} readOnly={calculated !== undefined}
        onChange={(event) => {
          const value = event.target.value;
          if (value !== "" && (!/^\d+$/.test(value) || Number(value) > max)) return;
          if (!values.age_band && band) onChange("age_band", band);
          onChange(key, value);
        }} />
    </label>;
  }

  return <>
    <label className="field ageMode">Age entry
      <select value={values.age_band || (useRecorded ? "recorded" : "")} onChange={(event) => onChange("age_band", event.target.value)}>
        {!values.age_band && <option value={useRecorded ? "recorded" : ""}>{useRecorded ? "Previously recorded age" : "Choose how to enter age"}</option>}
        <option value="auto">Calculate from dates</option>
        <option value="years">Enter completed years</option>
        <option value="months">Enter months and days</option>
        <option value="hours">Enter age under 24 hours</option>
      </select>
    </label>
    {auto && !band && <p className="small fieldFull">Enter valid birth and death dates to calculate age, or choose an entry method.</p>}
    {band === "years" && numberField("age_years", "Completed years", 999, auto ? estimate?.years : undefined)}
    {band === "months" && <>
      {numberField("age_months", "Completed months", 11, auto ? estimate?.months : undefined)}
      {numberField("age_days", "Additional days", 31, auto ? estimate?.days : undefined)}
    </>}
    {band === "hours" && <>
      <p className="small fieldFull">Enter the documented age. Dates alone do not establish elapsed hours.</p>
      {numberField("age_hours", "Hours", 23)}
      {numberField("age_minutes_seconds", "Minutes or seconds", 59)}
      <label className="field fieldThird">Unit
        <select value={values.age_subhour_unit || ""} onChange={(event) => {
          if (!values.age_band) onChange("age_band", "hours");
          onChange("age_subhour_unit", event.target.value);
        }}>
          <option value="">Choose a unit</option><option value="M">Minutes</option><option value="S">Seconds</option>
        </select>
      </label>
    </>}
    {showInfantNote && <p className="ageNotice fieldFull">For ages 0–7 days, complete items 14–19a on the reverse side of the physical certificate.</p>}
  </>;
}

function CertificateField({ field, values, onChange }: { field: Field; values: Values; onChange: Change }) {
  const valueKey = field.id === "certifier_address" ? "attendant_address" : field.id;
  const value = values[valueKey] ?? "";
  const width = full.has(field.id) ? "fieldFull" : thirds.has(field.id) ? "fieldThird" : "";
  if (field.type === "date" || field.type === "time") {
    const key = field.type + "_" + field.id;
    return <Picker kind={field.type} label={field.label} value={values[key] ?? ""}
      legacy={key in values ? undefined : value} className={width} onChange={(next) => onChange(key, next)} />;
  }
  if (field.id === "sex" || field.id === "autopsy") {
    const choices = field.id === "sex" ? ["Male", "Female"] : ["Yes", "No"];
    if (value && !choices.some((choice) => choice.toLowerCase() === value.toLowerCase())) choices.push(value);
    return <RadioChoices label={field.label} options={optionsFor(choices)} value={value}
      onChange={(next) => onChange(field.id, next)} className={width} />;
  }
  if (field.id in dropdowns) return <ListedField field={field} value={value} onChange={onChange} width={width} />;
  return <label className={"field " + width} aria-live={field.id === "attendant_other_detail" ? "polite" : undefined}>
    {field.label}
    {field.type === "multiline"
      ? <textarea rows={2} maxLength={1000} value={value} onChange={(event) => onChange(valueKey, event.target.value)}
        onBlur={(event) => onChange(valueKey, capitalizeWords(event.currentTarget.value.trim()))} />
      : <input maxLength={1000} value={value} onChange={(event) => onChange(valueKey, event.target.value)}
        onBlur={(event) => onChange(valueKey, capitalizeWords(event.currentTarget.value.trim()))} />}
  </label>;
}

const markLabels: Record<string, string> = {
  "19c": "Maternal condition", "21a": "Attendant", "22": "Attendance declaration",
};

export function CertificateFields({ groups, values, disabled, onChange }: {
  groups: FieldGroup[];
  values: Values;
  disabled: boolean;
  onChange: Change;
}) {
  return <div className="certificateGroups">
    {groups.map((group) => {
      const groupFields = fields.filter((field) => group.sections.includes(field.section));
      return <fieldset key={group.title} disabled={disabled} className="certificateGroup">
        <legend>{group.title}</legend>
        <div className="certificateGrid">
          {groupFields.map((field) => {
            if (["certifier_name", "certifier_title", "certifier_address", "certifier_address_line_2"].includes(field.id)) return null;
            if (field.id === "reviewer_name") {
              const reviewDate = groupFields.find((candidate) => candidate.id === "review_date");
              return <div className="reviewFields" key="review-pair">
                <CertificateField field={field} values={values} onChange={onChange} />
                {reviewDate && <CertificateField field={reviewDate} values={values} onChange={onChange} />}
              </div>;
            }
            if (field.id === "review_date") return null;
            if (field.section === "4") {
              if (field.id !== "birth_day") return null;
              const previous = [values.birth_day, values.birth_month, values.birth_year].filter(Boolean).join(" ");
              return <Picker key={field.id} kind="date" label="Date of birth" value={birthDate(values)}
                legacy={!birthDate(values) && !("birth_date" in values) ? previous : undefined}
                onChange={(value) => onChange("birth_date", value)} />;
            }
            if (field.section === "5") return field.id === "age_years" ? <AgeFields key={field.id} values={values} onChange={onChange} /> : null;
            if (field.id === "attendant_other_detail" && values.attendant_other !== "X") return null;
            if (field.id === "father_name" || field.id === "mother_maiden_name") {
              return <ParentFields key={field.id} parent={field.id === "father_name" ? "father" : "mother"} values={values} onChange={onChange} />;
            }
            if (field.type === "mark" || field.type === "checkbox") {
              const choices = groupFields.filter((item) => item.type === field.type && item.section === field.section);
              if (choices[0].id !== field.id) return null;
              const selected = choices.find((item) => values[item.id] === "X");
              return <RadioChoices key={field.id} label={markLabels[field.section]} className="fieldFull"
                options={choices.map((item) => ({ value: item.id, label: item.label }))}
                value={selected?.id ?? ""}
                onChange={(next) => {
                  if (selected?.id === "attendant_other" && next !== "attendant_other") onChange("attendant_other_detail", "");
                  if (next) onChange(next, "X");
                  else choices.forEach((item) => onChange(item.id, ""));
                }} />;
            }
            return <CertificateField key={field.id} field={field} values={values} onChange={onChange} />;
          })}
        </div>
      </fieldset>;
    })}
  </div>;
}
