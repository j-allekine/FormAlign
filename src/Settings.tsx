import { ArrowLeft, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "./components/ui/button";
import { capitalizeWords } from "./certificateValues";
import { desktop, deleteDoctor, saveDefaults, saveDoctor, type CertificateDefaults, type Doctor } from "./model";
import { SearchableSelect } from "./FieldControls";

const locationFields = [
  { key: "province", label: "Province" },
  { key: "city_municipality", label: "City / Municipality" },
] as const;

const fetalDefaultFields = [
  { key: "delivery_place_address", label: "Place of delivery" },
  { key: "delivery_place_city_municipality", label: "Delivery city / municipality" },
  { key: "delivery_place_province", label: "Delivery province" },
  { key: "fetal_attendant_title", label: "Attendant title" },
  { key: "fetal_attendant_address", label: "Attendant address" },
  { key: "fetal_reviewer_name", label: "Reviewed by" },
] as const;

const preparationFields = [
  { key: "preparer_name", label: "Prepared by" },
  { key: "preparer_title", label: "Prepared by title" },
] as const;

const registrarFields = [
  { key: "registrar_name", label: "Name in print" },
  { key: "registrar_title", label: "Title or position" },
] as const;

const attendantDefaultFields = ["attendant_name", "attendant_address", "certifier_title"] as const;
const defaultKeys: (keyof CertificateDefaults)[] = [
  ...locationFields.map(({ key }) => key), ...preparationFields.map(({ key }) => key),
  ...registrarFields.map(({ key }) => key), ...attendantDefaultFields,
  "death_place", "fetal_attendant_name", ...fetalDefaultFields.map(({ key }) => key),
];

export function Settings({
  defaults, doctors, onDefaults, onDoctors, onBack,
}: {
  defaults: CertificateDefaults;
  doctors: Doctor[];
  onDefaults: (defaults: CertificateDefaults) => void;
  onDoctors: (doctors: Doctor[]) => void;
  onBack: () => void;
}) {
  const [draft, setDraft] = useState(defaults);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | "new" | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const defaultsChanged = defaultKeys.some((key) => draft[key] !== defaults[key]);
  const doctorChanged = editingDoctor === "new" ? Boolean(name)
    : editingDoctor !== null && name !== editingDoctor.name;
  const attendantOptions = [{ value: "", label: "None selected" },
    ...[...new Set(doctors.map((doctor) => doctor.name))].map((name) => ({ value: name, label: name }))];

  function defaultField(key: keyof CertificateDefaults, label: string, multiline = false) {
    const change = (value: string) => setDraft((current) => ({ ...current, [key]: value }));
    return <label className="field" key={key}>
      {label}
      {multiline ? <textarea rows={2} maxLength={1000} value={draft[key]}
        onChange={(event) => change(event.target.value)}
        onBlur={(event) => change(capitalizeWords(event.currentTarget.value.trim()))} />
        : <input maxLength={1000} value={draft[key]} onChange={(event) => change(event.target.value)}
          onBlur={(event) => change(capitalizeWords(event.currentTarget.value.trim()))} />}
    </label>;
  }

  function openDoctor(doctor?: Doctor) {
    if (doctorChanged && !window.confirm("Discard unsaved attendant changes?")) return;
    setEditingDoctor(doctor ?? "new");
    setName(doctor?.name ?? "");
    setStatus("");
  }

  async function run(action: () => Promise<string>) {
    setBusy(true);
    try {
      setStatus(await action());
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  function submitDefaults(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const saved = await saveDefaults(draft);
      setDraft(saved);
      onDefaults(saved);
      return "Certificate defaults saved.";
    });
  }

  function submitDoctor(event: FormEvent) {
    event.preventDefault();
    if (!editingDoctor || !name.trim()) return;
    const id = editingDoctor === "new" ? null : editingDoctor.id;
    void run(async () => {
      const doctor = await saveDoctor(id, name);
      onDoctors([...doctors.filter((item) => item.id !== doctor.id), doctor]
        .sort((a, b) => a.name.localeCompare(b.name)));
      setEditingDoctor(null);
      return id === null ? "Attendant added." : "Attendant updated.";
    });
  }

  function removeDoctor(doctor: Doctor) {
    if (!window.confirm("Remove " + doctor.name + " from the attendants list?")) return;
    void run(async () => {
      await deleteDoctor(doctor.id);
      onDoctors(doctors.filter((item) => item.id !== doctor.id));
      if (editingDoctor !== "new" && editingDoctor?.id === doctor.id) setEditingDoctor(null);
      return "Attendant removed.";
    });
  }

  return <main className="settingsScreen">
    <header className="settingsHeader titleRow">
      <div className="editorTitle">
        <Button variant="ghost" disabled={busy} onClick={() => {
          if ((defaultsChanged || doctorChanged) && !window.confirm("Discard unsaved settings changes?")) return;
          onBack();
        }}><ArrowLeft size={16} /> Certificates</Button>
        <h1>Settings</h1>
      </div>
    </header>
    <div className="settingsScroll">
      <div className="settingsPanels">
        <section className="fields">
          <h2>Shared certificate defaults</h2>
          <p className="small">These values fill in new certificates and can be edited on each certificate.</p>
          <form id="certificate-defaults" onSubmit={submitDefaults}>
            <fieldset disabled={busy} className="settingsDefaults">
              <div className="settingsSubsection">
                <h3>Location</h3>
                <div className="fieldsGrid settingsLocationGrid">
                  {locationFields.map(({ key, label }) => defaultField(key, label))}
                </div>
              </div>
              <div className="settingsSubsection">
                <h3>Prepared by</h3>
                <div className="fieldsGrid settingsPreparationGrid">
                  {preparationFields.map(({ key, label }) => <label className="field" key={key}>
                    {label}<input maxLength={1000} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                      onBlur={(event) => setDraft({ ...draft, [key]: capitalizeWords(event.currentTarget.value.trim()) })} />
                  </label>)}
                </div>
              </div>
              <div className="settingsSubsection">
                <h3>Civil registrar</h3>
                <div className="fieldsGrid settingsPreparationGrid">
                  {registrarFields.map(({ key, label }) => <label className="field" key={key}>
                    {label}<input maxLength={1000} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                      onBlur={(event) => setDraft({ ...draft, [key]: capitalizeWords(event.currentTarget.value.trim()) })} />
                  </label>)}
                </div>
              </div>
            </fieldset>
          </form>
        </section>
        <section className="fields">
          <h2>Death Certificate defaults</h2>
          <fieldset form="certificate-defaults" disabled={busy} className="settingsDefaults settingsAttendantDefault">
            {defaultField("death_place", "Place of death", true)}
            <SearchableSelect label="Default attendant" className="settingsAttendantField"
              options={attendantOptions}
              value={draft.attendant_name}
              onChange={(value) => setDraft({ ...draft, attendant_name: value })} />
            <label className="field settingsAttendantField">Attendant title
              <input form="certificate-defaults" maxLength={1000} value={draft.certifier_title} onChange={(event) => setDraft({ ...draft, certifier_title: event.target.value })}
                onBlur={(event) => setDraft({ ...draft, certifier_title: capitalizeWords(event.currentTarget.value.trim()) })} />
            </label>
            <label className="field settingsAttendantAddress">Attendant address
              <textarea form="certificate-defaults" rows={2} maxLength={1000} value={draft.attendant_address}
                onChange={(event) => setDraft({ ...draft, attendant_address: event.target.value })}
                onBlur={(event) => setDraft({ ...draft, attendant_address: capitalizeWords(event.currentTarget.value.trim()) })} />
            </label>
          </fieldset>
        </section>
        <section className="fields">
          <h2>Fetal Death Certificate defaults</h2>
          <fieldset form="certificate-defaults" disabled={busy} className="settingsDefaults settingsAttendantDefault">
            {fetalDefaultFields.map(({ key, label }) => defaultField(key, label, key.endsWith("_address")))}
            <SearchableSelect label="Default attendant" options={attendantOptions} value={draft.fetal_attendant_name}
              onChange={(value) => setDraft((current) => ({ ...current, fetal_attendant_name: value }))} />
          </fieldset>
        </section>
        <section className="fields">
          <div className="titleRow">
            <div><h2>Attendants</h2><p className="small">Manage the attendants available on both forms.</p></div>
            <Button type="button" disabled={busy} onClick={() => openDoctor()}><Plus size={16} /> Add attendant</Button>
          </div>
          {editingDoctor && <form className="doctorForm" onSubmit={submitDoctor}>
            <h3>{editingDoctor === "new" ? "New attendant" : "Edit attendant"}</h3>
            <fieldset disabled={busy} className="doctorNameField">
    <label className="field">Attendant name<input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)}
                onBlur={(event) => setName(capitalizeWords(event.currentTarget.value.trim()))} /></label>
            </fieldset>
            <div className="doctorActions">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setEditingDoctor(null)}>Cancel</Button>
              <Button type="submit" disabled={!desktop || busy || !name.trim()}><Save size={16} /> Save attendant</Button>
            </div>
          </form>}
          <table className="records attendantsTable">
            <thead><tr><th>Name</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {doctors.map((doctor) => <tr key={doctor.id}>
                <td className="recordName">{doctor.name}</td>
                <td><div className="doctorActions">
                  <Button variant="outline" aria-label={"Edit " + doctor.name} disabled={busy} onClick={() => openDoctor(doctor)}><Pencil size={14} /> Edit</Button>
                  <Button variant="destructive" aria-label={"Remove " + doctor.name} disabled={!desktop || busy} onClick={() => removeDoctor(doctor)}><Trash2 size={14} /> Remove</Button>
                </div></td>
              </tr>)}
              {!doctors.length && <tr><td className="empty" colSpan={2}>No attendants added yet.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
      <p className="small scriptureNotice">
        Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. ESV Text Edition: 2025. The ESV text may not be quoted in any publication made available to the public by a Creative Commons license. The ESV may not be translated in whole or in part into any other language. Used by permission. All rights reserved.
      </p>
    </div>
    <footer className="editorFooter settingsFooter">
      <span className="small" role="status">{status || (!desktop ? "Browser preview only" : "")}</span>
      <Button type="submit" form="certificate-defaults" disabled={!desktop || busy || !defaultsChanged}><Save size={16} /> Save defaults</Button>
    </footer>
  </main>;
}
