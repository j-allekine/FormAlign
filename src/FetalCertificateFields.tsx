import { capitalizeWords } from "./certificateValues";
import { ListedField, RadioChoices, type FieldGroup } from "./CertificateFields";
import { Picker, SearchableSelect } from "./FieldControls";
import { fetalChoices, fetalDateFields, fetalNumbers, fetalOtherFields, isMultipleDelivery } from "./fetalValues";
import { fetalDeathTemplate, type Doctor, type Field, type Values } from "./model";

export const fetalSections = [
  { label: "Fetus and delivery", description: "Registration, identity, and delivery details", groups: [
    { title: "Registration", sections: ["Province", "City/Municipality", "Registry"] },
    { title: "Fetus", sections: ["1", "2"] },
    { title: "Date and place of delivery", sections: ["3", "4"] },
    { title: "Delivery details", sections: ["5a", "5b", "5c", "5d", "5e"] },
  ] },
  { label: "Mother", description: "Maiden name, personal details, and residence", groups: [
    { title: "Mother’s details", sections: ["6", "7", "8", "9", "10"] },
    { title: "Children born alive", sections: ["11a", "11b", "11c"] },
    { title: "Residence", sections: ["12"] },
  ] },
  { label: "Father and marriage", description: "Father’s details and parents’ marriage", groups: [
    { title: "Father’s details", sections: ["13", "14", "15", "16", "17"] },
    { title: "Parents’ marriage", sections: ["18a", "18b"] },
  ] },
  { label: "Medical certificate", description: "Causes, timing, attendance, and review", groups: [
    { title: "Causes of fetal death", sections: ["19a", "19b", "19c", "19d", "19e"] },
    { title: "Timing and pregnancy", sections: ["20", "21"] },
    { title: "Attendant certification", sections: ["22a", "22b"] },
    { title: "Reviewed by", sections: ["Reviewed"] },
  ] },
  { label: "Disposition and certifications", description: "Permit, informant, preparer, and registrar", groups: [
    { title: "Disposition, permit, and autopsy", sections: ["23", "24", "25", "26"] },
    { title: "Informant", sections: ["27"] },
    { title: "Prepared by", sections: ["28"] },
    { title: "Received by", sections: ["29"] },
    { title: "Registered by the civil registrar", sections: ["30"] },
  ] },
];

const conditionalParents = Object.fromEntries(Object.entries(fetalOtherFields).map(([parent, child]) => [child, parent]));
const datesByPrintField: Record<string, { id: string; label: string } | undefined> = {
  delivery_day: { id: "date_of_delivery", label: "Date of delivery" },
  parents_marriage_month: { id: "parents_marriage_date", label: "Parents’ marriage date" },
};
const printOnly = new Set(["delivery_month", "delivery_year", "parents_marriage_day", "parents_marriage_year"]);
const ordinals = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth"];
const nameField = /^(fetus|mother_maiden|father)_(first|middle|last)_name$/;
const radioFields = new Set(["fetus_sex", "fetus_died_timing", "attendant_attended_death", "autopsy"]);
const fieldLabels: Record<string, string> = {
  delivery_place_address: "Hospital, facility, or address",
  delivery_place_city_municipality: "Delivery city / municipality",
  delivery_place_province: "Delivery province",
  fetus_multiple_delivery_order: "Order in this delivery",
  fetus_weight_grams: "Fetal weight (grams)",
  mother_age_at_delivery_years: "Mother’s age at delivery (years)",
  father_age_at_delivery_years: "Father’s age at delivery (years)",
  pregnancy_length_weeks: "Length of pregnancy (completed weeks)",
  fetus_died_timing: "When did fetal death occur?",
  attendant_type: "Type of attendant",
  attendant_attended_death: "Did the attendant attend the death?",
  reviewer_name: "Name",
  reviewer_date: "Date",
};
const threeAcross = new Set(["province", "city_municipality", "registry_number",
  "mother_children_born_alive_total", "mother_children_still_living", "mother_children_born_alive_now_dead",
  "preparer_name", "preparer_title", "preparer_date", "received_by_name", "received_by_title", "received_by_date",
  "registrar_name", "registrar_title", "registrar_date"]);

function choiceOptions(values: string[]) {
  return [{ value: "", label: "None selected" }, ...values.map((value) => ({ value, label: value }))];
}

function showField(field: Field, values: Values) {
  if (field.id === "province" || field.id === "city_municipality") return false;
  if (printOnly.has(field.id) || field.input_type === "print mark") return false;
  if (field.id === "fetus_multiple_delivery_order") return isMultipleDelivery(values.delivery_type);
  const parent = conditionalParents[field.id];
  return !parent || values[parent]?.toLowerCase() === "other";
}

export function FetalCertificateFields({ groups, values, doctors, disabled, onChange }: {
  groups: FieldGroup[]; values: Values; doctors: Doctor[]; disabled: boolean;
  onChange: (key: string, value: string) => void;
}) {
  function control(field: Field) {
    const combinedDate = datesByPrintField[field.id];
    const id = combinedDate?.id ?? field.id;
    const namePart = /^(?:fetus|mother_maiden|father)_(first|middle|last)_name$/.exec(id)?.[1];
    const label = combinedDate?.label ?? fieldLabels[id] ?? (namePart
      ? namePart[0].toUpperCase() + namePart.slice(1) + " name"
      : field.label.replace(/^\d+[a-z]? /, ""));
    const value = values[id] ?? "";
    const update = (next: string) => onChange(id, next);
    if (fetalDateFields.has(id) || field.input_type === "time") {
      return <Picker kind={field.input_type === "time" ? "time" : "date"} label={label} value={value} onChange={update} />;
    }
    if (id === "fetus_multiple_delivery_order" || id === "birth_order") {
      return <SearchableSelect label={label} options={choiceOptions(ordinals)} value={value} onChange={update} />;
    }
    if (id === "attendant_name") {
      const names = doctors.map((doctor) => doctor.name);
      const options = choiceOptions([...new Set(names)]);
      if (value && !options.some((option) => option.value === value)) options.push({ value, label: value });
      return <SearchableSelect label={label} options={options} value={value} onChange={update} />;
    }
    const options = fetalChoices[id];
    if (options && radioFields.has(id)) {
      return <RadioChoices label={label} options={options.map((option) => ({ value: option, label: option }))}
        value={value} onChange={update} />;
    }
    if (options) return <SearchableSelect label={label} options={choiceOptions(options)} value={value} onChange={update} />;
    if (id.endsWith("_religion") || id.endsWith("_citizenship")) {
      return <ListedField field={{ ...field, label }} value={value} width="" onChange={onChange}
        optionsKey={id.endsWith("_religion") ? "religion" : "citizenship"} />;
    }
    if (field.input_type === "number") {
      return <label className="field">{label}<input inputMode="numeric" maxLength={String(fetalNumbers[id]).length}
        value={value} onChange={(event) => { if (/^\d*$/.test(event.target.value)) update(event.target.value); }} /></label>;
    }
    const long = field.input_type === "long text" || id.endsWith("_address");
    return <label className={"field" + (long ? " fieldFull" : "")}>{label}
      {long ? <textarea rows={2} maxLength={1000} value={value} onChange={(event) => update(event.target.value)} />
        : <input maxLength={1000} value={value} onChange={(event) => update(event.target.value)}
          onBlur={(event) => { if (nameField.test(id)) update(capitalizeWords(event.currentTarget.value.trim())); }} />}
    </label>;
  }

  return <div className="certificateGroups">{groups.map((group) => <fieldset key={group.title} disabled={disabled} className="certificateGroup">
    <legend>{group.title}</legend>
    <div className="certificateGrid fetalGrid">
      {fetalDeathTemplate.fields.filter((field) => group.sections.includes(field.section) && showField(field, values))
        .map((field) => <div key={field.id} className={
          nameField.test(field.id) || threeAcross.has(field.id) ? "fieldThird"
            : field.input_type === "long text" || field.id.endsWith("_address")
              || ["fetus_sex", "fetus_died_timing", "attendant_attended_death"].includes(field.id) ? "fieldFull" : ""
        }>{control(field)}</div>)}
    </div>
  </fieldset>)}</div>;
}
