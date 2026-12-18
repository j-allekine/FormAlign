import { ArrowLeft, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "./components/ui/button";
import { capitalizeWords } from "./certificateValues";
import { desktop, deleteDoctor, saveDefaults, saveDoctor, type CertificateDefaults, type Doctor } from "./model";

const defaultFields = [
  { key: "province", label: "Province" },
  { key: "city_municipality", label: "City / Municipality" },
  { key: "death_place", label: "Place of death" },
  { key: "preparer_name", label: "Prepared by · Name in print" },
  { key: "preparer_title", label: "Prepared by · Title or position" },
  { key: "certifier_title", label: "Certifier · Title or position (default: Attending Physician)" },
] as const;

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
  const defaultsChanged = defaultFields.some(({ key }) => draft[key] !== defaults[key]);
  const doctorChanged = editingDoctor === "new" ? Boolean(name)
    : editingDoctor !== null && name !== editingDoctor.name;

  function openDoctor(doctor?: Doctor) {
    if (doctorChanged && !window.confirm("Discard unsaved doctor changes?")) return;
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
      return id === null ? "Doctor added." : "Doctor updated.";
    });
  }

  function removeDoctor(doctor: Doctor) {
    if (!window.confirm("Remove " + doctor.name + " from the doctors list?")) return;
    void run(async () => {
      await deleteDoctor(doctor.id);
      onDoctors(doctors.filter((item) => item.id !== doctor.id));
      if (editingDoctor !== "new" && editingDoctor?.id === doctor.id) setEditingDoctor(null);
      return "Doctor removed.";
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
          <h2>Certificate defaults</h2>
          <p className="small">These values fill in new certificates. Place of death, preparer details, and certifier title can be edited on each certificate.</p>
          <form id="certificate-defaults" onSubmit={submitDefaults}>
            <fieldset disabled={busy} className="fieldsGrid">
              {defaultFields.map(({ key, label }) => <label className="field" key={key}>
                {label}
                {key === "death_place"
                  ? <textarea rows={2} maxLength={1000} value={draft[key]}
                    onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                    onBlur={(event) => setDraft({ ...draft, [key]: capitalizeWords(event.currentTarget.value.trim()) })} />
                  : <input maxLength={1000} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                    onBlur={(event) => setDraft({ ...draft, [key]: capitalizeWords(event.currentTarget.value.trim()) })} />}
              </label>)}
            </fieldset>
          </form>
        </section>
        <section className="fields">
          <div className="titleRow">
            <div><h2>Doctors</h2><p className="small">Choose a saved doctor when filling in the Medical Certificate stage.</p></div>
            <Button type="button" disabled={busy} onClick={() => openDoctor()}><Plus size={16} /> Add doctor</Button>
          </div>
          {editingDoctor && <form className="doctorForm" onSubmit={submitDoctor}>
            <h3>{editingDoctor === "new" ? "New doctor" : "Edit doctor"}</h3>
            <fieldset disabled={busy} className="doctorNameField">
              <label className="field">Doctor’s name<input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)}
                onBlur={(event) => setName(capitalizeWords(event.currentTarget.value.trim()))} /></label>
            </fieldset>
            <div className="doctorActions">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setEditingDoctor(null)}>Cancel</Button>
              <Button type="submit" disabled={!desktop || busy || !name.trim()}><Save size={16} /> Save doctor</Button>
            </div>
          </form>}
          <table className="records doctorsTable">
            <thead><tr><th>Name</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {doctors.map((doctor) => <tr key={doctor.id}>
                <td className="recordName">{doctor.name}</td>
                <td><div className="doctorActions">
                  <Button variant="outline" aria-label={"Edit " + doctor.name} disabled={busy} onClick={() => openDoctor(doctor)}><Pencil size={14} /> Edit</Button>
                  <Button variant="ghost" aria-label={"Remove " + doctor.name} disabled={!desktop || busy} onClick={() => removeDoctor(doctor)}><Trash2 size={14} /> Remove</Button>
                </div></td>
              </tr>)}
              {!doctors.length && <tr><td className="empty" colSpan={2}>No doctors added yet.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
    </div>
    <footer className="editorFooter settingsFooter">
      <span className="small" role="status">{status || (!desktop ? "Browser preview only" : "")}</span>
      <Button type="submit" form="certificate-defaults" disabled={!desktop || busy || !defaultsChanged}><Save size={16} /> Save defaults</Button>
    </footer>
  </main>;
}
