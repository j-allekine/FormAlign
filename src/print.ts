import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, PrintScaling, type PDFFont } from "pdf-lib";
import { deathTemplate, fields, page, type PrintTemplate, type Values } from "./model";
import { printValues } from "./certificateValues";
import { fetalPrintValues } from "./fetalValues";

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

function wrapAcrossWidths(text: string, widths: number[], measure: (text: string) => number) {
  const lines: string[] = [];
  let lineIndex = 0;
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    while (!line && lineIndex < widths.length - 1 && measure(word) > widths[lineIndex]) lineIndex++;
    const joined = line ? line + " " + word : word;
    if (line && measure(joined) > widths[lineIndex]) {
      lines.push(line);
      lineIndex++;
      if (lineIndex >= widths.length) return [...lines, word];
      line = word;
    } else {
      line = joined;
    }
  }
  return line ? [...lines, line] : lines;
}

function placements(values: Values, font: PDFFont, activeFields: typeof fields, hasCauseIntervals: boolean) {
  const lines: Placement[] = [];
  const errors: string[] = [];
  const handledFields = new Set<string>();
  const minimumCauseSize = 7;
  const defaultMinimumTextSize = 8;
  const fixedSizeFields = new Set([
    "registry_number", "birth_day", "birth_month", "birth_year",
    "age_years", "age_months", "age_days", "age_hours", "age_minutes_seconds",
    "burial_permit_number", "transfer_permit_number",
  ]);
  for (const field of activeFields) {
    const text = values[field.id]?.trim().toUpperCase();
    const layout = field.print_layout;
    if (!text || !layout) continue;
    if (handledFields.has(field.id)) continue;
    const size = layout.font_size_pt;
    const minimumTextSize = layout.min_font_size_pt ?? defaultMinimumTextSize;
    const measure = (value: string) => font.widthOfTextAtSize(value, size);
    const spacing = layout.line_spacing_pt;
    const normalWidth = layout.usable_width_pt + (spacing ? -3 : 1.5);
    const overflow = layout.overflow_right;
    const extraWidth = overflow && !values[overflow.only_if_empty]?.trim() ? overflow.width_pt : 0;
    const maxWidth = normalWidth + extraWidth;

    if (hasCauseIntervals && field.id.startsWith("cause_") && measure(text.replace(/\s+/g, " ")) > maxWidth) {
      const intervalId = field.id.replace("cause_", "interval_");
      const intervalField = activeFields.find((candidate) => candidate.id === intervalId);
      const intervalLayout = intervalField?.print_layout;
      const intervalText = values[intervalId]?.trim().replace(/\s+/g, " ").toUpperCase() ?? "";
      const causeText = text.replace(/\s+/g, " ");
      const causeLeft = layout.anchor_x_pt - layout.usable_width_pt / 2;
      const intervalSize = intervalLayout?.font_size_pt ?? size;
      const intervalWidth = intervalText && intervalField?.print_layout
        ? font.widthOfTextAtSize(intervalText, intervalSize)
        : 0;
      const intervalMaxWidth = (intervalLayout?.usable_width_pt ?? 0) + 1.5;
      const separation = 4;

      if (!intervalLayout) {
        errors.push(field.label + " is too long for the printed field.");
        continue;
      }
      const intervalRight = intervalLayout.anchor_x_pt + intervalLayout.usable_width_pt / 2;
      if (intervalText && intervalWidth > intervalMaxWidth) {
        errors.push((intervalField?.label ?? "Cause interval") + " is too long for the printed field.");
        continue;
      }

      const availableCauseWidth = intervalRight - causeLeft - intervalWidth - (intervalText ? separation : 0);
      const naturalSize = Math.min(size, availableCauseWidth * size / font.widthOfTextAtSize(causeText, size));
      const causeSize = Math.min(size, naturalSize - 0.5 / Math.max(1, font.widthOfTextAtSize(causeText, 1)));
      if (causeSize < minimumCauseSize) {
        errors.push(field.label + " is too long to fit legibly beside its interval. Shorten the wording or use the approved continuation process.");
        continue;
      }
      const causeWidth = font.widthOfTextAtSize(causeText, causeSize);
      const causeRight = causeLeft + causeWidth;
      const naturalIntervalX = intervalLayout.anchor_x_pt - intervalWidth / 2;
      const intervalX = intervalText ? Math.max(naturalIntervalX, causeRight + separation) : intervalRight;

      lines.push({
        id: field.id + "-0", text: causeText, x: causeLeft, size: causeSize,
        baseline: layout.baseline_y_pt,
      });
      if (intervalText) {
        lines.push({
          id: intervalId + "-0", text: intervalText, x: intervalX, size: intervalSize,
          baseline: intervalLayout.baseline_y_pt,
        });
      }
      handledFields.add(intervalId);
      continue;
    }

    if (field.id === "certifier_address" && values.attendant_address?.trim()) {
      const continuation = activeFields.find((candidate) => candidate.id === "certifier_address_line_2");
      const continuationLayout = continuation?.print_layout;
      const address = values.attendant_address.trim().replace(/\s+/g, " ").toUpperCase();
      if (!continuationLayout) {
        errors.push("Attendant address continuation layout is unavailable.");
        continue;
      }
      const widths = [layout.usable_width_pt + 1.5, continuationLayout.usable_width_pt + 1.5];
      const addressParts = (fontSize: number) => wrapAcrossWidths(
        address, widths, (value) => font.widthOfTextAtSize(value, fontSize),
      );
      const addressFits = (fontSize: number, parts: string[]) => parts.length <= 2
        && parts.every((part, index) => font.widthOfTextAtSize(part, fontSize) <= widths[index]);

      let addressSize = size;
      let parts = addressParts(addressSize);
      if (!addressFits(addressSize, parts)) {
        let low = minimumTextSize;
        let high = size;
        let best: { size: number; parts: string[] } | undefined;
        const minimumParts = addressParts(minimumTextSize);
        if (addressFits(minimumTextSize, minimumParts)) {
          best = { size: minimumTextSize, parts: minimumParts };
          for (let attempt = 0; attempt < 16; attempt++) {
            const candidateSize = (low + high) / 2;
            const candidateParts = addressParts(candidateSize);
            if (addressFits(candidateSize, candidateParts)) {
              best = { size: candidateSize, parts: candidateParts };
              low = candidateSize;
            } else {
              high = candidateSize;
            }
          }
        }
        if (best) {
          addressSize = best.size;
          parts = best.parts;
        }
      }

      if (!addressFits(addressSize, parts)) {
        errors.push("Attendant address is too long for its two printed lines at 8 pt. Shorten the address to print it.");
        handledFields.add("certifier_address_line_2");
        continue;
      }
      parts.forEach((part, index) => {
        const lineLayout = index === 0 ? layout : continuationLayout;
        const width = font.widthOfTextAtSize(part, addressSize);
        const x = lineLayout.alignment === "right" ? lineLayout.anchor_x_pt - width
          : lineLayout.alignment === "left" ? lineLayout.anchor_x_pt
            : lineLayout.anchor_x_pt - width / 2;
        lines.push({
          id: "attendant-address-" + index,
          text: part,
          x,
          size: addressSize,
          baseline: lineLayout.baseline_y_pt,
        });
      });
      handledFields.add("certifier_address_line_2");
      continue;
    }

    const canShrink = (field.type === "text" || field.type === "multiline")
      && !fixedSizeFields.has(field.id)
      && !field.id.startsWith("interval_");
    const getParts = (fontSize: number) => {
      const measureAtSize = (value: string) => font.widthOfTextAtSize(value, fontSize);
      return spacing
        ? text.split(/\r?\n/).flatMap((paragraph) => wrap(paragraph.trim(), maxWidth, measureAtSize))
        : [text.replace(/\s+/g, " ")];
    };
    const fits = (fontSize: number, parts: string[]) =>
      parts.length <= 2 && parts.every((part) => font.widthOfTextAtSize(part, fontSize) <= maxWidth);

    let textSize = size;
    let parts = getParts(textSize);
    if (canShrink && !fits(textSize, parts)) {
      let low = minimumTextSize;
      let high = size;
      let best: { size: number; parts: string[] } | undefined;
      const minimumParts = getParts(minimumTextSize);
      if (fits(minimumTextSize, minimumParts)) {
        best = { size: minimumTextSize, parts: minimumParts };
        for (let attempt = 0; attempt < 16; attempt++) {
          const candidateSize = (low + high) / 2;
          const candidateParts = getParts(candidateSize);
          if (fits(candidateSize, candidateParts)) {
            best = { size: candidateSize, parts: candidateParts };
            low = candidateSize;
          } else {
            high = candidateSize;
          }
        }
      }
      if (best) {
        textSize = best.size;
        parts = best.parts;
      }
    }

    if (!fits(textSize, parts)) {
      errors.push(field.label + " is too long for the printed field.");
      continue;
    }
    parts.forEach((part, index) => {
      const width = font.widthOfTextAtSize(part, textSize);
      const anchor = layout.anchor_x_pt;
      let x = layout.alignment === "right" ? anchor - width : layout.alignment === "left" ? anchor : anchor - width / 2;
      if (extraWidth && layout.alignment === "center" && width > normalWidth) {
        x = anchor - normalWidth / 2;
      }
      if (layout.name_bounds_x_pt) {
        const [left, right] = layout.name_bounds_x_pt;
        x = Math.max(left, Math.min(x, right - width));
      }
      lines.push({
        id: field.id + "-" + index, text: part, x, size: textSize,
        baseline: layout.baseline_y_pt + (index - (parts.length - 1) / 2) * (spacing ?? 0),
      });
    });
  }
  return { lines, errors };
}

export async function renderCertificate(values: Values, fontBytes?: Uint8Array, template: PrintTemplate = deathTemplate) {
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const font = fontBytes
    ? await document.embedFont(fontBytes, { subset: true })
    : await document.embedFont(StandardFonts.CourierBold);
  const isDeath = template.id === deathTemplate.id;
  const printableValues = isDeath ? printValues(values) : fetalPrintValues(values);
  const templateFields = template.fields.filter((field) => field.printable);
  const layout = placements(printableValues, font, templateFields, isDeath);
  const templatePage = template.pages[0] ?? page;
  const sheet = document.addPage([templatePage.width, templatePage.height]);
  document.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  for (const line of layout.lines) {
    sheet.drawText(line.text, { x: line.x, y: templatePage.height - line.baseline, size: line.size, font });
  }
  return { ...layout, page: templatePage, bytes: await document.save() };
}
