import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Placement } from "./print";
import { certificateForm, page as deathPage } from "./model";

export function PrintWindow() {
  const payload = (window as Window & { certificatePrint?: { lines: Placement[]; templateVersion: string } }).certificatePrint;
  const lines = payload?.lines ?? [];
  const page = payload ? certificateForm(payload.templateVersion)?.template.pages[0] ?? deathPage : deathPage;
  useEffect(() => {
    let active = true;
    document.fonts.ready.then(() => {
      if (active) requestAnimationFrame(() => {
        invoke("print_current_window").catch((error) => window.alert(String(error)));
      });
    });
    return () => { active = false; };
  }, []);
  return <>
    <style>{`
      @page { size: ${page.width}pt ${page.height}pt; margin: 0; }
      html, body, #root { margin: 0; padding: 0; background: white; }
      .printPage { position: relative; width: ${page.width}pt; height: ${page.height}pt; }
      .printPage svg { width: 100%; height: 100%; display: block; }
    `}</style>
    <div className="printPage"><svg viewBox={`0 0 ${page.width} ${page.height}`}>
      {lines.map((line) => <text key={line.id} x={line.x} y={line.baseline}
        fontFamily="Courier New" fontWeight="bold" fontSize={line.size}>{line.text}</text>)}
    </svg></div>
  </>;
}
