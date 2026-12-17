import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, PrintScaling, type PDFFont } from "pdf-lib";
import { fields, page, type Values } from "./model";
import { printValues } from "./certificateValues";

export interface Placement {
  id: string;
  text: string;
  x: number;
  baseline: number;
  size: number;
}

function wrap(text: string, width: number, measure: (text: string) => number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const joined = line ? line + " " + word : word;
    if (line && measure(joined) > width) {
      lines.push(line);
      line = word;
    } else {
      line = joined;
    }
  }
  return [...lines, line];
}

function placements(values: Values, font: PDFFont) {
  const lines: Placement[] = [];
  const errors: string[] = [];
  for (const field of fields) {
    const text = values[field.id]?.trim().toUpperCase();
    const layout = field.print_layout;
    if (!text || !layout) continue;
    const size = layout.font_size_pt;
    const measure = (value: string) => font.widthOfTextAtSize(value, size);
    const spacing = layout.line_spacing_pt;
    const maxWidth = layout.usable_width_pt + (spacing ? -3 : 1.5);
    const parts = spacing
      ? text.split(/\r?\n/).flatMap((paragraph) => wrap(paragraph.trim(), maxWidth, measure))
      : [text.replace(/\s+/g, " ")];
    if (parts.length > 2 || parts.some((part) => measure(part) > maxWidth)) {
      errors.push(field.label + " is too long for the printed field.");
      continue;
    }
    parts.forEach((part, index) => {
      const width = measure(part);
      const anchor = layout.anchor_x_pt;
      let x = layout.alignment === "right" ? anchor - width : layout.alignment === "left" ? anchor : anchor - width / 2;
      if (layout.name_bounds_x_pt) {
        const [left, right] = layout.name_bounds_x_pt;
        x = Math.max(left, Math.min(x, right - width));
      }
      lines.push({
        id: field.id + "-" + index, text: part, x, size,
        baseline: layout.baseline_y_pt + (index - (parts.length - 1) / 2) * (spacing ?? 0),
      });
    });
  }
  return { lines, errors };
}

export async function renderCertificate(values: Values, fontBytes?: Uint8Array) {
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const font = fontBytes
    ? await document.embedFont(fontBytes, { subset: true })
    : await document.embedFont(StandardFonts.CourierBold);
  const layout = placements(printValues(values), font);
  const sheet = document.addPage([page.width, page.height]);
  document.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  for (const line of layout.lines) {
    sheet.drawText(line.text, { x: line.x, y: page.height - line.baseline, size: line.size, font });
  }
  return { ...layout, bytes: await document.save() };
}
