import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, FilePlus2, FolderOpen, Trash2, Printer, Search, Settings as SettingsIcon } from "lucide-react";
import { Button } from "./components/ui/button";
import { CertificateFields, type FieldGroup } from "./CertificateFields";
import { ageLabel, deathDateLabel, recordName, recordDeathDate } from "./certificateValues";
import { Settings } from "./Settings";
import { CompactPreview, PreviewDialog } from "./Preview";
import { desktop, emptyDefaults, fields, listCertificates, listDoctors, loadDefaults, loadFont, deleteCertificate, saveCertificate, savePdf, printCertificate, type Certificate, type CertificateDefaults, type Doctor, type Values } from "./model";
import { renderCertificate, type Placement } from "./print";

const sections: { label: string; description: string; groups: FieldGroup[] }[] = [
  {
    label: "Personal information", description: "Identity, dates, and address",
    groups: [
      { title: "Identity", sections: ["1", "2", "7", "8", "9", "11"] },
      { title: "Birth and death", sections: ["3", "4", "6"] },
      { title: "Age at death", sections: ["5"] },
      { title: "Residence and parents", sections: ["10", "12", "13"] },
    ],
  },
  {
    label: "Medical certificate", description: "Cause of death and certification",
    groups: [
      { title: "Causes of death", sections: ["19b"] },
      { title: "Maternal condition", sections: ["19c"] },
      { title: "External cause and autopsy", sections: ["19d", "20"] },
      { title: "Attendance", sections: ["21a", "21b"] },
      { title: "Certification of death", sections: ["22"], doctorPicker: true },
    ],
  },
  {
    label: "Disposal and permits", description: "Disposition and permits",
    groups: [
      { title: "Disposition and cemetery", sections: ["23", "25"] },
      { title: "Burial or cremation permit", sections: ["24a"] },
      { title: "Transfer permit", sections: ["24b"] },
    ],
  },
  {
    label: "Informant and preparer", description: "People completing the form",
    groups: [
      { title: "Informant", sections: ["26"] },
      { title: "Prepared by", sections: ["27"] },
    ],
  },
];

export function App() {
  const [records, setRecords] = useState<Certificate[]>([]);
  const [screen, setScreen] = useState<"home" | "editor" | "settings">("home");
  const [defaults, setDefaults] = useState<CertificateDefaults>(emptyDefaults);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [defaultsReady, setDefaultsReady] = useState(!desktop);
  const editing = screen === "editor";
  const [id, setId] = useState<number | null>(null);
  const [values, setValues] = useState<Values>({});
  const [stage, setStage] = useState(0);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [font, setFont] = useState<Uint8Array>();
  const [lines, setLines] = useState<Placement[]>([]);
  const [previewErrors, setPreviewErrors] = useState<string[]>([]);
  const [hasScan, setHasScan] = useState(false);
  const formScroller = useRef<HTMLDivElement>(null);
  const review = useRef<HTMLDialogElement>(null);
  const savedValues = useRef<Values>({});
  const unsavedDialog = useRef<HTMLDialogElement>(null);
  const [leaveAction, setLeaveAction] = useState<"home" | "close">("home");
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const [deleting, setDeleting] = useState<Certificate | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [finalReview, setFinalReview] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    listCertificates().then(setRecords).catch((error) => setStatus(String(error)));
    loadFont().then(setFont).catch((error) => setStatus(String(error)));
    loadDefaults().then((saved) => { setDefaults(saved); setDefaultsReady(true); }).catch((error) => setStatus(String(error)));
    listDoctors().then(setDoctors).catch((error) => setStatus(String(error)));
  }, []);

  useEffect(() => {
    const image = new Image();
    image.onload = () => setHasScan(true);
    image.src = "/certificate-scan.png";
    return () => { image.onload = null; };
  }, []);

  useEffect(() => {
    if (!editing) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      renderCertificate(values, font).then((result) => {
        if (!active) return;
        setLines(result.lines);
        setPreviewErrors(result.errors);
      }).catch((error) => {
        if (active) setPreviewErrors([String(error)]);
      });
    }, 120);
    return () => { active = false; window.clearTimeout(timeout); };
  }, [editing, values, font]);

  useEffect(() => {
    formScroller.current?.scrollTo({ top: 0 });
    formScroller.current?.querySelector<HTMLElement>("#stage-title")?.focus({ preventScroll: true });
  }, [stage, editing]);

  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    const stop = getCurrentWindow().onCloseRequested((event) => {
      if (!dirty && !busy) return;
      event.preventDefault();
      if (busy) return;
      setLeaveAction("close");
      if (!unsavedDialog.current?.open) unsavedDialog.current?.showModal();
    });
    stop.then((unlisten) => { if (disposed) unlisten(); });
    return () => { disposed = true; void stop.then((unlisten) => unlisten()); };
  }, [dirty, busy]);

  function finishLeaving() {
    unsavedDialog.current?.close();
    setDirty(false);
    if (leaveAction === "close") {
      void getCurrentWindow().destroy();
    } else {
      setStatus("");
      setScreen("home");
    }
  }

  async function removeRecord() {
    if (!deleting) return;
    setBusy(true);
    setDeleteError("");
    try {
      await deleteCertificate(deleting.id);
      setRecords((items) => items.filter((record) => record.id !== deleting.id));
      deleteDialog.current?.close();
      setDeleting(null);
      setStatus("Certificate deleted.");
    } catch (error) {
      setDeleteError(String(error));
    } finally { setBusy(false); }
  }

  function open(record?: Certificate) {
    savedValues.current = record?.values ?? { ...defaults, age_band: "auto" };
    setId(record?.id ?? null);
    setValues(record?.values ?? { ...defaults, age_band: "auto" });
    setStage(0);
    setLines([]);
    setPreviewErrors([]);
    setDirty(false);
    setStatus("");
    setScreen("editor");
  }

  function goHome() {
    if (dirty) {
      setLeaveAction("home");
      unsavedDialog.current?.showModal();
      return;
    }
    setStatus("");
    setDirty(false);
    setScreen("home");
  }

  function change(key: string, value: string) {
    setValues((current) => {
      const next = { ...current, [key]: value };
      const field = fields.find((item) => item.id === key);
      if (value === "X" && (field?.type === "mark" || field?.type === "checkbox")) {
        for (const other of fields) {
          if (other.id !== key && other.section === field.section && other.type === field.type) next[other.id] = "";
        }
      }
      const keys = new Set([...Object.keys(next), ...Object.keys(savedValues.current)]);
      setDirty([...keys].some((key) => (next[key] ?? "") !== (savedValues.current[key] ?? "")));
      return next;
    });
    setStatus("");
  }

  function showPreview(final: boolean) {
    setFinalReview(final);
    review.current?.showModal();
  }

  async function save() {
    setBusy(true);
    try {
      const record = await saveCertificate(id, values);
      savedValues.current = record.values;
      setId(record.id);
      setDirty(false);
      setRecords((items) => [record, ...items.filter((item) => item.id !== record.id)]);
      setStatus("Certificate saved.");
      return true;
    } catch (error) {
      setStatus(String(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function exportPdf() {
    if (!font) return;
    setBusy(true);
    try {
      const result = await renderCertificate(values, font);
      if (result.errors.length) throw new Error(result.errors.join(" "));
      if (!result.lines.length) throw new Error("Enter at least one value before exporting.");
      if (await savePdf(result.bytes)) setStatus("PDF saved. Print at Actual Size (100%).");
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveAndPrint() {
    if (!font) return;
    setBusy(true);
    try {
      const result = await renderCertificate(values, font);
      if (result.errors.length) throw new Error(result.errors.join(" "));
      if (!result.lines.length) throw new Error("Enter certificate information before printing.");
      const record = await saveCertificate(id, values);
      savedValues.current = record.values;
      setId(record.id);
      setDirty(false);
      setRecords((items) => [record, ...items.filter((item) => item.id !== record.id)]);
      setStatus("Certificate saved. Opening print dialog…");
      await printCertificate(result.lines);
      setStatus("Certificate saved. Print at Actual Size (100%).");
    } catch (error) {
      setStatus(String(error));
    } finally { setBusy(false); }
  }

  const selection = sections[stage];
  const lastStage = stage === sections.length - 1;
  const results = records.filter(({ values: item }) =>
    [item.first_name, item.middle_name, item.last_name, deathDateLabel(item)]
      .filter(Boolean).join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const title = [values.first_name, values.last_name].filter(Boolean).join(" ") || "New certificate";

  return <div className="app">
    {screen === "settings" ? <Settings defaults={defaults} doctors={doctors} onDefaults={setDefaults} onDoctors={setDoctors} onBack={goHome} />
      : !editing ? <main className="home">
      <header className="homeHeader">
        <div className="titleRow">
          <h1>Certificates</h1>
          <div className="homeActions"><Button disabled={!defaultsReady} onClick={() => open()}><FilePlus2 size={16} /> New certificate</Button><Button variant="outline" aria-label="Settings" disabled={!defaultsReady} onClick={() => setScreen("settings")}><SettingsIcon size={16} /></Button></div>
        </div>
        <label className="search">
          <Search size={17} aria-hidden="true" />
          <input aria-label="Search records" placeholder="Search by name or date of death" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        {status && <p className="small" role="status">{status}</p>}
      </header>
      <div className={records.length ? "recordsScroll" : "recordsScroll emptyTable"}>
        <table className="records">
          <thead><tr><th>Name</th><th>Age</th><th>Date of death</th><th>Actions</th></tr></thead>
          <tbody>
            {results.map((record) => {
              const name = recordName(record.values);
              return <tr key={record.id}>
                <td className="recordName">{name}</td>
                <td>{ageLabel(record.values)}</td>
                <td>{recordDeathDate(record.values)}</td>
                <td><div className="recordActions">
                  <Button className="iconAction" variant="ghost" title={"Open " + name} aria-label={"Open " + name} onClick={() => open(record)}><FolderOpen size={17} /></Button>
                  <Button className="iconAction deleteAction" variant="ghost" title={"Delete " + name} aria-label={"Delete " + name} onClick={() => { setDeleting(record); setDeleteError(""); deleteDialog.current?.showModal(); }}><Trash2 size={17} /></Button>
                </div></td>
              </tr>;
            })}
            {!results.length && <tr><td colSpan={4} className="empty">{query.trim() ? "No certificates match your search" : "No certificates saved yet."} {query.trim() && <Button variant="ghost" onClick={() => setQuery("")}>Clear search</Button>}</td></tr>}
          </tbody>
        </table>
      </div><p className="small recordCount">{results.length} of {records.length} certificates</p>
    </main> : <main className="editor">
      <header className="editorHeader">
        <div className="titleRow">
          <div className="editorTitle">
            <Button variant="ghost" disabled={busy} onClick={goHome}><ArrowLeft size={16} /> Certificates</Button>
            <h1>{title}</h1>
          </div>
        </div>
        <nav className="stepper" aria-label="Certificate stages">
          <span className="currentStageMarker" aria-hidden="true"
            style={{ left: ((stage + 0.5) / sections.length * 100) + "%" }} />
          <ol className="stages">
            {sections.map((section, index) => <li key={section.label}>
              <button type="button" aria-current={index === stage ? "step" : undefined} disabled={busy} onClick={() => setStage(index)}>
                <span className="stageNumber">{index + 1}</span>
                <strong>{section.label}</strong>
              </button>
            </li>)}
          </ol>
        </nav>
      </header>

      <div className="editorBody">
        <div className="formColumn" ref={formScroller}>
          <section className="fields stageForm" aria-labelledby="stage-title">
            <header className="formHeading">
              <h2 id="stage-title" tabIndex={-1}>{selection.label}</h2>
              <p className="small">{selection.description}</p>
            </header>
            <div className="stageFields">
              <CertificateFields groups={selection.groups} doctors={doctors} values={values} disabled={busy} onChange={change} />
              <div className="formActions">
                <Button className="stageNext" disabled={busy} onClick={() => lastStage ? showPreview(true) : setStage(stage + 1)}>
                  {lastStage ? <><Printer size={16} /> Review certificate</> : <>Next <ArrowRight size={16} /></>}
                </Button>
                <Button className="stageBack" variant="outline" disabled={busy || stage === 0} onClick={() => setStage(stage - 1)}>
                  <ArrowLeft size={16} /> Back
                </Button>
              </div>
            </div>
          </section>
        </div>
        <CompactPreview lines={lines} hasScan={hasScan} errors={previewErrors} onEnlarge={() => showPreview(false)} />
      </div>

      <PreviewDialog dialog={review} lines={lines} hasScan={hasScan} errors={previewErrors} status={status} busy={busy}
        onPrint={saveAndPrint} finalReview={finalReview} canSave={desktop && dirty && !busy} onSave={save}
        canExport={desktop && Boolean(font) && !busy && lines.length > 0 } onExport={exportPdf} />
    </main>}
    <dialog ref={unsavedDialog} className="confirmationDialog" aria-labelledby="unsaved-title"
      onCancel={(event) => { if (busy) event.preventDefault(); }}>
      <h2 id="unsaved-title">Save your changes?</h2>
      <p>You have unsaved changes to this certificate.</p>
      <p role="status" className="small">{status}</p>
      <div className="confirmationActions">
        <Button variant="outline" disabled={busy} onClick={() => unsavedDialog.current?.close()}>Keep editing</Button>
        <Button variant="ghost" disabled={busy} onClick={finishLeaving}>Discard changes</Button>
        <Button disabled={busy || !desktop} onClick={async () => { if (await save()) finishLeaving(); }}>Save changes</Button>
      </div>
    </dialog>
    <dialog ref={deleteDialog} className="confirmationDialog" aria-labelledby="delete-title"
      onCancel={(event) => { if (busy) event.preventDefault(); }}>
      <h2 id="delete-title">Delete certificate?</h2>
      <p>{deleting ? recordName(deleting.values) : ""} will be removed from the records list.</p>
      {deleteError && <p role="alert" className="small">{deleteError}</p>}
      <div className="confirmationActions">
        <Button variant="outline" disabled={busy} onClick={() => deleteDialog.current?.close()}>Cancel</Button>
        <Button disabled={busy || !desktop} onClick={removeRecord}>Delete certificate</Button>
      </div>
    </dialog>
  </div>;
}
