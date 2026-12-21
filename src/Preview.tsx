import { useEffect, useRef, useState, type WheelEvent as ReactWheelEvent } from "react";
import { ArrowLeft, Info, Maximize2, Minus, Plus, Printer, Save, X } from "lucide-react";
import { Button } from "./components/ui/button";
import { page, type PrintPage } from "./model";
import type { Placement } from "./print";

type Sheet = { lines: Placement[]; hasScan: boolean; pageInfo?: PrintPage };
type Zoom = "page" | "width" | number;

function CertificateSheet({ lines, hasScan, pageInfo = page }: Sheet) {
  return <svg className="certificateSheet" viewBox={["0", "0", pageInfo.width, pageInfo.height].join(" ")} aria-label="Certificate placement preview" role="img">
    {hasScan && <image href={pageInfo.scan_src ?? "/certificate-scan.png"} width={pageInfo.scan_width_pt ?? pageInfo.width} height={pageInfo.scan_height_pt ?? pageInfo.height} />}
    {lines.map((line) => <text key={line.id} x={line.x} y={line.baseline} fontFamily="Courier New, monospace" fontWeight="bold" fontSize={line.size}>{line.text}</text>)}
  </svg>;
}

function PreviewIssues({ errors, hasScan }: { errors: string[]; hasScan: boolean }) {
  return <>
    {!hasScan && <p className="previewNote">Blank form scan unavailable. Entered values are shown on their own.</p>}
    {errors.length > 0 && <ul className="errors">{errors.map((error) => <li key={error}>{error}</li>)}</ul>}
  </>;
}

export function CompactPreview({ lines, hasScan, pageInfo, errors, onEnlarge }: Sheet & {
  errors: string[];
  onEnlarge: () => void;
}) {
  return <aside className="preview">
    <div className="previewCard">
      <header className="previewHeading"><h2>Print preview</h2></header>
      <button className="previewThumbnail" aria-label="Enlarge certificate preview" onClick={onEnlarge}>
        <div className="paper"><CertificateSheet lines={lines} hasScan={hasScan} pageInfo={pageInfo} /></div>
      </button>
      <div className="previewActions">
        <Button variant="outline" className="enlargeButton" onClick={onEnlarge}><Maximize2 size={15} /> Enlarge preview</Button>
        <PreviewIssues errors={errors} hasScan={hasScan} />
      </div>
    </div>
  </aside>;
}

export function PreviewDialog({ dialog, lines, hasScan, pageInfo, errors, status, busy, finalReview, canSave, onSave, canExport, onExport, onPrint }: Sheet & {
  onPrint: () => void;
  dialog: React.RefObject<HTMLDialogElement | null>;
  errors: string[];
  status: string;
  busy: boolean;
  finalReview: boolean;
  canSave: boolean;
  onSave: () => void;
  canExport: boolean;
  onExport: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const templatePage = pageInfo ?? page;
  const widthAt100 = templatePage.width * 96 / 72;
  const [zoom, setZoom] = useState<Zoom>("page");
  const [available, setAvailable] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth) setAvailable({ width: element.clientWidth, height: element.clientHeight });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const width = Math.max(1, available.width - 36);
  const height = Math.max(1, available.height - 36);
  const paperWidth = zoom === "width" ? width
    : zoom === "page" ? Math.min(width, height * templatePage.width / templatePage.height)
    : widthAt100 * zoom / 100;
  const percent = Math.round(paperWidth / widthAt100 * 100);

  function zoomTo(next: Zoom) {
    setZoom(next);
    viewport.current?.scrollTo({ top: 0, left: 0 });
  }

  function handlePreviewWheel(event: ReactWheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();

    const viewportElement = viewport.current;
    const paper = viewportElement?.querySelector<HTMLElement>(".paper");
    const oldPaperBounds = paper?.getBoundingClientRect();
    const nextPercent = Math.max(25, Math.min(250, percent + (event.deltaY < 0 ? 10 : -10)));
    if (nextPercent === percent) return;

    const pointerX = event.clientX;
    const pointerY = event.clientY;
    const pageX = oldPaperBounds ? (pointerX - oldPaperBounds.left) / oldPaperBounds.width : 0.5;
    const pageY = oldPaperBounds ? (pointerY - oldPaperBounds.top) / oldPaperBounds.height : 0;
    setZoom(nextPercent);

    requestAnimationFrame(() => {
      const newPaperBounds = viewport.current?.querySelector<HTMLElement>(".paper")?.getBoundingClientRect();
      if (!viewport.current || !newPaperBounds || !oldPaperBounds) return;
      viewport.current.scrollLeft += newPaperBounds.left + pageX * newPaperBounds.width - pointerX;
      viewport.current.scrollTop += newPaperBounds.top + pageY * newPaperBounds.height - pointerY;
    });
  }

  return <dialog ref={dialog} className="review" aria-labelledby="review-title"
    onCancel={(event) => { if (busy) event.preventDefault(); }}
    onClose={() => zoomTo("page")}>
    <div className="reviewLayout">
      <header className="reviewHeader">
        <h2 id="review-title">{finalReview ? "Review & print" : "Print preview"}</h2>
        <div className="zoomTools" role="group" aria-label="Preview zoom">
          <Button variant={zoom === "page" ? "default" : "outline"} aria-pressed={zoom === "page"} onClick={() => zoomTo("page")}>Fit page</Button>
          <Button variant={zoom === "width" ? "default" : "outline"} aria-pressed={zoom === "width"} onClick={() => zoomTo("width")}>Fit width</Button>
          <Button variant="ghost" aria-label="Zoom out" disabled={percent <= 25} onClick={() => zoomTo(Math.max(25, percent - 25))}><Minus size={16} /></Button>
          <output className="zoomPercent" aria-label="Preview zoom percentage">{percent}%</output>
          <Button variant="ghost" aria-label="Zoom in" disabled={percent >= 250} onClick={() => zoomTo(Math.min(250, percent + 25))}><Plus size={16} /></Button>
          <span className="zoomHint" aria-hidden="true">Ctrl + scroll</span>
        </div>
        <Button variant="ghost" aria-label="Close print preview" disabled={busy} onClick={() => dialog.current?.close()}><X size={20} /></Button>
      </header>
      <div className="reviewContent">
      <div className="reviewScroll" ref={viewport}
        onWheel={handlePreviewWheel}
        aria-label="Certificate preview. Hold Ctrl and scroll to zoom; scroll normally to move through the page."
        title="Hold Ctrl and scroll over the page to zoom">
        <span className="sr-only">Hold Ctrl and scroll over the page to zoom. Scroll normally to move through the page.</span>
        <div className="reviewCanvas">
          <div className="paper" style={{ width: paperWidth }}><CertificateSheet lines={lines} hasScan={hasScan} pageInfo={templatePage} /></div>
          <PreviewIssues errors={errors} hasScan={hasScan} />
        </div>
      </div>
      </div>
      <footer className="reviewFooter">
        <div className="reviewNote">
          <Info size={16} aria-hidden="true" />
          <span role="status" className="small">{status || (templatePage.scan_src
            ? "Use 8.5 × 13 in paper at Actual Size (100%). Only the entered values print."
            : "For printing, use Actual Size (100%).")}</span>
        </div>
        <div className="reviewButtons">
          <Button variant="outline" disabled={busy} onClick={() => dialog.current?.close()}><ArrowLeft size={16} /> Back to editing</Button>
          <div className="reviewActions">
            {finalReview && <Button variant="outline" onClick={onSave} disabled={!canSave}><Save size={16} /> Save certificate</Button>}
            {(!finalReview || templatePage.scan_src) && <Button variant="outline" onClick={onExport} disabled={!canExport}><Printer size={16} /> Download PDF</Button>}
            {finalReview && <Button disabled={!canExport} onClick={onPrint}><Printer size={16} /> Save &amp; print</Button>}
          </div>
        </div>
      </footer>
    </div>
  </dialog>;
}
