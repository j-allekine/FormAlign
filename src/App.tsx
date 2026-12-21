import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, ChevronLeft, ChevronRight, FilePlus2, FolderOpen, Trash2, Printer, Search, Settings as SettingsIcon } from "lucide-react";
import { Button } from "./components/ui/button";
import { CertificateFields, type FieldGroup } from "./CertificateFields";
import { ageLabel, deathDateLabel, formatDate, recordName, recordDeathDate, validateCertificate } from "./certificateValues";
import { FetalCertificateFields, fetalSections } from "./FetalCertificateFields";
import { fetalOtherFields, fetalRecordName, isMultipleDelivery, newFetalValues, validateFetalValues } from "./fetalValues";
import { Settings } from "./Settings";
import { CompactPreview, PreviewDialog } from "./Preview";
import { certificateForm, certificateForms, desktop, emptyDefaults, fetalTemplateVersion, fields, listCertificates, listDoctors, loadDefaults, loadFont, deleteCertificate, saveCertificate, savePdf, printCertificate, templateVersion, type Certificate, type CertificateDefaults, type CertificateVersion, type Doctor, type Values } from "./model";
import { renderCertificate, type Placement } from "./print";

function todayLocalIso() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

const deathSections: { label: string; description: string; groups: FieldGroup[] }[] = [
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
      { title: "Attendant certification and review", sections: ["22"] },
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
      { title: "Registered at the office of the civil registrar", sections: ["29"] },
    ],
  },
];

function displayRecordName(record: Certificate) {
  if (record.templateVersion !== fetalTemplateVersion) {
    return record.templateVersion === templateVersion ? recordName(record.values) : "Unknown certificate";
  }
  const fetus = fetalRecordName(record.values);
  const mother = fetalRecordName(record.values, true);
  return fetus || (mother ? "Mother: " + mother : "Untitled fetal death certificate");
}

export function App() {
  const [records, setRecords] = useState<Certificate[]>([]);
  const [screen, setScreen] = useState<"home" | "editor" | "settings">("home");
  const [defaults, setDefaults] = useState<CertificateDefaults>(emptyDefaults);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [defaultsReady, setDefaultsReady] = useState(!desktop);
  const editing = screen === "editor";
  const [id, setId] = useState<number | null>(null);
  const [values, setValues] = useState<Values>({});
  const [version, setVersion] = useState<CertificateVersion>(templateVersion);
  const [formFilter, setFormFilter] = useState("all");
  const activeForm = certificateForm(version)!;
  const template = activeForm.template;
  const pageInfo = template.pages[0];
  const scanSource = pageInfo.scan_src ?? "/certificate-scan.png";
  const isFetal = version === fetalTemplateVersion;
  const sections = isFetal ? fetalSections : deathSections;
  const validate = isFetal ? validateFetalValues : validateCertificate;
  const [stage, setStage] = useState(0);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [font, setFont] = useState<Uint8Array>();
  const [lines, setLines] = useState<Placement[]>([]);
  const [previewErrors, setPreviewErrors] = useState<string[]>([]);
  const [loadedScan, setLoadedScan] = useState("");
  const hasScan = loadedScan === scanSource;
  const formScroller = useRef<HTMLDivElement>(null);
  const review = useRef<HTMLDialogElement>(null);
  const savedValues = useRef<Values>({});
  const unsavedDialog = useRef<HTMLDialogElement>(null);
  const [leaveAction, setLeaveAction] = useState<"home" | "close">("home");
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const newDialog = useRef<HTMLDialogElement>(null);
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
    image.onload = () => setLoadedScan(scanSource);
    image.src = scanSource;
    return () => { image.onload = null; };
  }, [scanSource]);

  useEffect(() => {
    if (!editing) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      renderCertificate(values, font, template).then((result) => {
        if (!active) return;
        setLines(result.lines);
        setPreviewErrors(result.errors);
      }).catch((error) => {
        if (active) setPreviewErrors([String(error)]);
      });
    }, 120);
    return () => { active = false; window.clearTimeout(timeout); };
  }, [editing, values, font, template]);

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

  function open(record?: Certificate, newVersion: CertificateVersion = templateVersion) {
    const form = certificateForm(record?.templateVersion ?? newVersion);
    if (!form) { setStatus("This certificate requires a newer form template."); return; }
    const fetal = form.version === fetalTemplateVersion;
    const today = todayLocalIso();
    const initialValues: Values = record ? { ...record.values } : fetal ? newFetalValues(defaults, today) : {
      province: defaults.province, city_municipality: defaults.city_municipality, death_place: defaults.death_place,
      preparer_name: defaults.preparer_name, preparer_title: defaults.preparer_title,
      registrar_name: defaults.registrar_name, registrar_title: defaults.registrar_title,
      certifier_title: defaults.certifier_title,
      certifier_name: defaults.attendant_name,
      attendant_address: defaults.attendant_address,
      age_band: "auto",
      certifier_attended: "X",
      review_date: today,
      preparer_date: today,
      date_registrar_date: today,
    };
    if (record && !fetal) {
      if (!("attendant_address" in initialValues)) {
        initialValues.attendant_address = [initialValues.certifier_address, initialValues.certifier_address_line_2]
          .map((part) => part?.trim())
          .filter(Boolean)
          .join(" ");
      }
      delete initialValues.certifier_address;
      delete initialValues.certifier_address_line_2;
    }
    savedValues.current = initialValues;
    newDialog.current?.close();
    setVersion(form.version);
    setId(record?.id ?? null);
    setValues(initialValues);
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
      const field = isFetal ? undefined : fields.find((item) => item.id === key);
      if (value === "X" && (field?.type === "mark" || field?.type === "checkbox")) {
        for (const other of fields) {
          if (other.id !== key && other.section === field.section && other.type === field.type) next[other.id] = "";
        }
      }
      if (isFetal) {
        const detail = fetalOtherFields[key];
        if (detail && value !== "Other") delete next[detail];
        if (key === "delivery_type" && !isMultipleDelivery(value)) delete next.fetus_multiple_delivery_order;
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
      const record = await saveCertificate(id, values, version);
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
    const validationErrors = validate(values);
    if (validationErrors.length) { setStatus(validationErrors.join(" ")); return; }
    setBusy(true);
    try {
      const result = await renderCertificate(values, font, template);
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
    const validationErrors = validate(values);
    if (validationErrors.length) { setStatus(validationErrors.join(" ")); return; }
    setBusy(true);
    try {
      const result = await renderCertificate(values, font, template);
      if (result.errors.length) throw new Error(result.errors.join(" "));
      if (!result.lines.length) throw new Error("Enter certificate information before printing.");
      const record = await saveCertificate(id, values, version);
      savedValues.current = record.values;
      setId(record.id);
      setDirty(false);
      setRecords((items) => [record, ...items.filter((item) => item.id !== record.id)]);
      setStatus("Certificate saved. Opening print dialog…");
      await printCertificate(result.lines, version);
      setStatus("Certificate saved. Print at Actual Size (100%).");
    } catch (error) {
      setStatus(String(error));
    } finally { setBusy(false); }
  }

  const selection = sections[stage];
  const lastStage = stage === sections.length - 1;
  const searchTerm = query.trim().toLowerCase();
  const numericDateSearch = /^[\d\s./-]+$/.test(searchTerm) && /\d/.test(searchTerm);
  const results = records.filter((record) => {
    if (formFilter !== "all" && formFilter !== record.templateVersion) return false;
    const item = record.values;
    const fetal = record.templateVersion === fetalTemplateVersion;
    const dates = (fetal ? [formatDate("delivery", item.date_of_delivery), item.date_of_delivery]
      : [deathDateLabel(item), recordDeathDate(item), item.date_death_date, item.death_date]).filter(Boolean);
    const names = fetal ? [item.fetus_first_name, item.fetus_middle_name, item.fetus_last_name,
      item.mother_maiden_first_name, item.mother_maiden_middle_name, item.mother_maiden_last_name,
      fetalRecordName(item, true)] : [item.first_name, item.middle_name, item.last_name];
    const searchableText = [displayRecordName(record), names.filter(Boolean).join(" "), ...dates]
      .filter(Boolean).join(" ").toLowerCase();
    const numericDates = dates.map((date) => date.replace(/\D/g, "")).join(" ");
    return searchableText.includes(searchTerm) ||
      (numericDateSearch && numericDates.includes(searchTerm.replace(/\D/g, "")));
  });
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(results.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageResults = results.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const firstResult = results.length ? (currentPage - 1) * pageSize + 1 : 0;
  const lastResult = Math.min(currentPage * pageSize, results.length);
  const formErrors = validate(values);
  const visibleErrors = [...previewErrors, ...formErrors];
  const recordTitle = isFetal ? fetalRecordName(values)
    : (values.first_name?.trim() || values.last_name?.trim() ? recordName(values) : "");
  const title = recordTitle || activeForm.label;

  return <div className="app">
    <aside className="verseBanner" aria-label="Scripture for work">
      <span className="verseIcon" aria-hidden="true"><BookOpen size={19} strokeWidth={1.8} /></span>
      <blockquote className="verseQuote">“Whatever you do, work heartily, as for the Lord and not for men.”</blockquote>
      <cite className="verseReference">Colossians 3:23 <span>ESV</span></cite>
    </aside>
    {screen === "settings" ? <Settings defaults={defaults} doctors={doctors} onDefaults={setDefaults} onDoctors={setDoctors} onBack={goHome} />
      : !editing ? <main className="home">
      <header className="homeHeader">
        <div className="titleRow">
          <h1>Certificates</h1>
          <div className="homeActions"><Button disabled={!defaultsReady} onClick={() => newDialog.current?.showModal()}><FilePlus2 size={16} /> New certificate</Button><Button variant="outline" aria-label="Settings" disabled={!defaultsReady} onClick={() => setScreen("settings")}><SettingsIcon size={16} /></Button></div>
        </div>
        <div className="homeFilters">
          <label className="search">
            <Search size={17} aria-hidden="true" />
            <input aria-label="Search records" placeholder="Search by name or date" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
          </label>
          <select className="formFilter" aria-label="Filter by form" value={formFilter}
            onChange={(event) => { setFormFilter(event.target.value); setPage(1); }}>
            <option value="all">All forms</option>
            {certificateForms.map((form) => <option key={form.version} value={form.version}>{form.label}</option>)}
          </select>
        </div>
        {status && <p className="small" role="status">{status}</p>}
      </header>
      <div className={records.length ? "recordsScroll" : "recordsScroll emptyTable"}>
        <table className="records certificateRecords">
          <thead><tr><th>Name</th><th>Form</th><th>Age / Gestation</th><th>Date</th><th>Actions</th></tr></thead>
          <tbody>
            {pageResults.map((record) => {
              const name = displayRecordName(record);
              const fetal = record.templateVersion === fetalTemplateVersion;
              const weeks = record.values.pregnancy_length_weeks;
              return <tr key={record.id}>
                <td className="recordName">{name}</td>
                <td data-label="Form">{certificateForm(record.templateVersion)?.label ?? "Unknown form"}</td>
                <td data-label={fetal ? "Gestation" : "Age"}>{fetal ? (weeks ? weeks + " weeks" : "—") : ageLabel(record.values)}</td>
                <td data-label={fetal ? "Delivery date" : "Date of death"}>{fetal ? formatDate("delivery", record.values.date_of_delivery) || "—" : recordDeathDate(record.values)}</td>
                <td className="recordActionsCell"><div className="recordActions">
                  <Button className="iconAction" variant="ghost" title={"Open " + name} aria-label={"Open " + name} onClick={() => open(record)}><FolderOpen size={17} /></Button>
                  <Button className="iconAction deleteAction" variant="ghost" title={"Delete " + name} aria-label={"Delete " + name} onClick={() => { setDeleting(record); setDeleteError(""); deleteDialog.current?.showModal(); }}><Trash2 size={17} /></Button>
                </div></td>
              </tr>;
            })}
            {!results.length && <tr><td colSpan={5} className="empty">{query.trim() || formFilter !== "all" ? "No certificates match your filters." : "No certificates saved yet."} {query.trim() && <Button variant="ghost" onClick={() => { setQuery(""); setPage(1); }}>Clear search</Button>}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="tableFooter">
        <p className="small recordCount" aria-live="polite">
          {results.length ? `Showing ${firstResult}–${lastResult} of ${results.length} certificates` : `0 of ${records.length} certificates`}
        </p>
        {results.length > 0 && <nav className="pagination" aria-label="Certificate table pages">
          <Button variant="outline" className="pageButton" aria-label="Previous page" disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /> Previous</Button>
          <span className="small pageLabel" aria-current="page">Page {currentPage} of {pageCount}</span>
          <Button variant="outline" className="pageButton" aria-label="Next page" disabled={currentPage === pageCount}
            onClick={() => setPage(currentPage + 1)}>Next <ChevronRight size={16} /></Button>
        </nav>}
      </div>
    </main> : <main className="editor">
      <header className="editorHeader">
        <div className="titleRow">
          <div className="editorTitle">
            <Button variant="ghost" disabled={busy} onClick={goHome}><ArrowLeft size={16} /> Certificates</Button>
            <h1>{title}</h1>
            {recordTitle && <span className="small">{activeForm.label}</span>}
          </div>
          {id !== null && <Button variant="outline" disabled={busy} onClick={() => showPreview(true)}>
            <Printer size={16} /> Review &amp; print
          </Button>}
        </div>
        <nav className={"stepper" + (isFetal ? " fetalStepper" : "")} aria-label="Certificate stages">
          <span className="currentStageMarker" aria-hidden="true"
            style={{ left: ((stage + 0.5) / sections.length * 100) + "%" }} />
          <ol className={"stages" + (isFetal ? " fetalStages" : "")}>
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
              {isFetal ? <FetalCertificateFields groups={selection.groups} values={values} doctors={doctors} disabled={busy} onChange={change} />
                : <CertificateFields groups={selection.groups} values={values} disabled={busy} onChange={change} />}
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
        <CompactPreview pageInfo={pageInfo} lines={lines} hasScan={hasScan} errors={visibleErrors} onEnlarge={() => showPreview(false)} />
      </div>

      <PreviewDialog pageInfo={pageInfo} dialog={review} lines={lines} hasScan={hasScan} errors={visibleErrors} status={status} busy={busy}
        onPrint={saveAndPrint} finalReview={finalReview} canSave={desktop && dirty && !busy && formErrors.length === 0} onSave={save}
        canExport={desktop && Boolean(font) && !busy && lines.length > 0 && formErrors.length === 0 && previewErrors.length === 0} onExport={exportPdf} />
    </main>}
    <dialog ref={newDialog} className="confirmationDialog" aria-labelledby="new-certificate-title">
      <h2 id="new-certificate-title">New certificate</h2>
      <div className="formChoices">
        {certificateForms.map((form) => <Button key={form.version} variant="outline"
          onClick={() => open(undefined, form.version)}>{form.label}<ArrowRight size={16} aria-hidden="true" /></Button>)}
      </div>
      <div className="confirmationActions">
        <Button variant="ghost" onClick={() => newDialog.current?.close()}>Cancel</Button>
      </div>
    </dialog>
    <dialog ref={unsavedDialog} className="confirmationDialog" aria-labelledby="unsaved-title"
      onCancel={(event) => { if (busy) event.preventDefault(); }}>
      <h2 id="unsaved-title">{leaveAction === "close" ? "Close without saving?" : "Leave without saving?"}</h2>
      <p>Your changes to this certificate haven’t been saved.</p>
      <p role="status" className="small">{status}</p>
      <div className="confirmationActions unsavedActions">
        <Button disabled={busy} onClick={() => unsavedDialog.current?.close()}>Keep editing</Button>
        <Button variant="ghost" className="discardButton" disabled={busy} onClick={finishLeaving}>
          {leaveAction === "close" ? "Discard and close" : "Discard and leave"}
        </Button>
      </div>
    </dialog>
    <dialog ref={deleteDialog} className="confirmationDialog" aria-labelledby="delete-title"
      onCancel={(event) => { if (busy) event.preventDefault(); }}>
      <h2 id="delete-title">Delete certificate?</h2>
      <p>{deleting ? displayRecordName(deleting) : ""} will be removed from the records list.</p>
      {deleteError && <p role="alert" className="small">{deleteError}</p>}
      <div className="confirmationActions">
        <Button variant="outline" disabled={busy} onClick={() => deleteDialog.current?.close()}>Cancel</Button>
        <Button disabled={busy || !desktop} onClick={removeRecord}>Delete certificate</Button>
      </div>
    </dialog>
  </div>;
}
