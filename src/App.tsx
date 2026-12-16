import { useEffect, useState } from "react";
import { FilePlus2, FileText, Printer, Save, Search } from "lucide-react";
import { Button } from "./components/ui/button";
import { desktop, fields, listCertificates, loadFont, page, sample, saveCertificate, savePdf, type Certificate, type Values } from "./model";
import { renderCertificate, type Placement } from "./print";

const sections = [
  { label: "Registration", ids: ["header"] },
  { label: "Personal information", ids: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13"] },
  { label: "Medical certificate", ids: ["19b", "19c", "19d", "20", "21a", "21b", "22"] },
  { label: "Disposal and permits", ids: ["23", "24a", "24b", "25"] },
  { label: "Informant and preparer", ids: ["26", "27"] },
];

export function App() {
  const [records, setRecords] = useState<Certificate[]>([]);
  const [id, setId] = useState<number | null>(null);
  const [values, setValues] = useState<Values>({});
  const [tab, setTab] = useState("Personal information");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [font, setFont] = useState<Uint8Array>();
  const [lines, setLines] = useState<Placement[]>([]);
  const [previewErrors, setPreviewErrors] = useState<string[]>([]);
  const [hasScan, setHasScan] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    listCertificates().then(setRecords).catch((error) => setStatus(String(error)));
    loadFont().then(setFont).catch((error) => setStatus(String(error)));
  }, []);

  useEffect(() => {
    const image = new Image();
    image.onload = () => setHasScan(true);
    image.src = "/certificate-scan.png";
    return () => { image.onload = null; };
  }, []);

  useEffect(() => {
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
  }, [values, font]);

  function open(record?: Certificate) {
    if (busy || (dirty && !window.confirm("Discard unsaved changes?"))) return;
    setId(record?.id ?? null);
    setValues(record?.values ?? {});
    setDirty(false);
    setStatus("");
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
      return next;
    });
    setDirty(true);
    setStatus("");
  }

  async function save() {
    setBusy(true);
    try {
      const record = await saveCertificate(id, values);
      setId(record.id);
      setDirty(false);
      setRecords((items) => [record, ...items.filter((item) => item.id !== record.id)]);
      setStatus("Draft saved.");
    } catch (error) {
      setStatus(String(error));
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

  const selection = sections.find((section) => section.label === tab)!;
  const results = records.filter(({ values: item }) =>
    [item.first_name, item.last_name, item.registry_number, item.death_date].filter(Boolean).join(" ").toLowerCase().includes(query.toLowerCase()));
  const title = [values.first_name, values.last_name].filter(Boolean).join(" ") || "New certificate";

  return <div className="app">
    <header className="top">
      <div className="brand"><span className="logo"><FileText size={20} /></span>FormAlign</div>
      <span className="edition">Death certificate</span>
    </header>
    <div className="workspace">
      <aside className="sidebar">
        <div className="sidebarTitle"><h2>Records</h2><span>{records.length}</span></div>
        <Button onClick={() => open()}><FilePlus2 size={16} /> New certificate</Button>
        <label className="search"><Search size={16} /><input aria-label="Search records" placeholder="Search records" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="recordList">
          {results.map((record) => <button key={record.id} className={id === record.id ? "record selected" : "record"} onClick={() => open(record)}>
            <strong>{[record.values.first_name, record.values.last_name].filter(Boolean).join(" ") || "Untitled certificate"}</strong>
            <span>{record.values.registry_number || record.values.death_date || "Draft"}</span>
          </button>)}
          {!results.length && <p className="small">{records.length ? "No matching records." : "Saved records will appear here."}</p>}
        </div>
      </aside>
      <main className="editor">
        <div className="editorTitle"><div><p className="small">{id ? "Saved certificate" : "Certificate editor"}</p><h1>{title}</h1></div>
          <Button variant="outline" disabled={busy || !desktop || !dirty} onClick={save}><Save size={16} /> Save draft</Button>
        </div>
        {!desktop && <p className="notice">Browser preview. Open FormAlign for SQLite storage and PDF export.</p>}
        <nav className="tabs" aria-label="Certificate sections">
          {sections.map((section) => <button key={section.label} aria-pressed={tab === section.label} onClick={() => setTab(section.label)}>{section.label}</button>)}
        </nav>
        <section className="fields">
          <h2>{selection.label}</h2>
          <fieldset disabled={busy} className="fieldsGrid">
            {fields.filter((field) => selection.ids.includes(field.section)).map((field) => {
              const mark = ["mark", "checkbox"].includes(field.type);
              return <label className={mark ? "field choice" : "field"} key={field.id}>
                {mark ? <><input type="checkbox" checked={values[field.id] === "X"} onChange={(event) => change(field.id, event.target.checked ? "X" : "")} />{field.label}</>
                : <>{field.label}{field.type === "multiline"
                  ? <textarea rows={2} maxLength={1000} value={values[field.id] ?? ""} onChange={(event) => change(field.id, event.target.value)} />
                  : <input maxLength={1000} value={values[field.id] ?? ""} onChange={(event) => change(field.id, event.target.value)} />}</>}
              </label>;
            })}
          </fieldset>
        </section>
        <div className="footer"><Button variant="ghost" disabled={busy} onClick={() => {
          if (dirty && !window.confirm("Replace unsaved changes with fictional sample data?")) return;
          setId(null); setValues(sample); setDirty(true); setStatus("");
        }}>Load fictional sample</Button><span role="status" className="small">{status}</span></div>
      </main>
      <aside className="preview">
        <div className="previewTitle"><h2>Print preview</h2><span className="small">Front page</span></div>
        <div className="sheet">
          <svg viewBox={["0", "0", page.width, page.height].join(" ")} aria-label="Certificate placement preview" role="img">
            {hasScan && <image href="/certificate-scan.png" width={page.width} height={page.height} />}
            {lines.map((line) => <text key={line.id} x={line.x} y={line.baseline} fontFamily="Courier New, monospace" fontWeight="bold" fontSize={line.size}>{line.text}</text>)}
          </svg>
        </div>
        {previewErrors.length > 0 && <ul className="errors">{previewErrors.map((error) => <li key={error}>{error}</li>)}</ul>}
        <Button onClick={exportPdf} disabled={!desktop || !font || busy || !lines.length || !!previewErrors.length}><Printer size={16} /> Save print PDF</Button>
      </aside>
    </div>
  </div>;
}
