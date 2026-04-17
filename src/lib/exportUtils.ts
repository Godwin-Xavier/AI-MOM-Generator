import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType,
  Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType,
  Header, Footer, PageNumber, NumberFormat,
  convertInchesToTwip, ImageRun,
} from "docx";
import jsPDF from "jspdf";

/* ═══════════════════════════════════════════════════════════════
   TYPES
   ═══════════════════════════════════════════════════════════════ */
export type ExportMetadata = {
  title?: string;
  date?: string;
  attendees?: string;
  location?: string;
};

/* ═══════════════════════════════════════════════════════════════
   INTERNAL HELPERS
   ═══════════════════════════════════════════════════════════════ */
function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function triggerDownload(blob: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

/** Extract plain text from an element */
function textOf(el: Element): string {
  return (el.textContent || "").replace(/\s+/g, " ").trim();
}

/* ═══════════════════════════════════════════════════════════════
   SHARED BADGE COLOUR MAP
   ═══════════════════════════════════════════════════════════════ */
const BADGE_STYLES: Record<string, { bg: [number, number, number]; fg: [number, number, number] }> = {
  'HIGH':        { bg: [254, 226, 226], fg: [153,  27,  27] },
  'MEDIUM':      { bg: [254, 243, 199], fg: [146,  64,  14] },
  'LOW':         { bg: [209, 250, 229], fg: [  6,  95,  70] },
  'NOT STARTED': { bg: [224, 231, 255], fg: [ 55,  48, 163] },
  'IN PROGRESS': { bg: [254, 249, 195], fg: [113,  63,  18] },
  'COMPLETED':   { bg: [209, 250, 229], fg: [  6,  95,  70] },
  'STRATEGIC':   { bg: [237, 233, 254], fg: [ 91,  33, 182] },
  'OPERATIONAL': { bg: [224, 242, 254], fg: [  3, 105, 161] },
  'TECHNICAL':   { bg: [240, 253, 244], fg: [ 22, 101,  52] },
  'FINANCIAL':   { bg: [255, 247, 237], fg: [154,  52,  18] },
  'CRITICAL':    { bg: [254, 202, 202], fg: [127,  29,  29] },
};

function hexOf(rgb: [number, number, number]): string {
  return rgb.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function getBadge(cell: Element): { label: string; bg: [number, number, number]; fg: [number, number, number] } | null {
  const span = cell.querySelector('span[style]');
  if (!span) return null;
  const label = (span.textContent || '').trim();
  const bs = BADGE_STYLES[label.toUpperCase()];
  return bs ? { label, ...bs } : null;
}

/* ═══════════════════════════════════════════════════════════════
   PDF EXPORT — pixel-perfect via html2canvas
   ═══════════════════════════════════════════════════════════════ */

/** Full CSS that mirrors the TipTap editor / preview styling */
const EDITOR_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; font-size: 14px; color: #334155; line-height: 1.75; background: #fff; }
  h1 { font-size: 26px; font-weight: 800; color: #0f172a; border-bottom: 2.5px solid #4f46e5; padding-bottom: 10px; margin: 24px 0 16px; letter-spacing: -0.02em; }
  h2 { font-size: 19px; font-weight: 700; color: #4f46e5; margin: 28px 0 10px; letter-spacing: -0.01em; }
  h3 { font-size: 15px; font-weight: 600; color: #1e293b; margin: 18px 0 8px; }
  h4 { font-size: 13px; font-weight: 600; color: #334155; margin: 14px 0 6px; }
  p  { margin: 6px 0 10px; }
  strong, b { font-weight: 700; }
  em, i { font-style: italic; }
  s, del { text-decoration: line-through; }
  a { color: #4f46e5; text-decoration: underline; }
  ul, ol { padding-left: 22px; margin: 8px 0; }
  li { margin: 4px 0; }
  li::marker { color: #4f46e5; font-weight: 700; }
  blockquote {
    border-left: 3px solid #4f46e5;
    padding: 8px 16px;
    color: #64748b;
    font-style: italic;
    background: rgba(79,70,229,0.04);
    border-radius: 0 6px 6px 0;
    margin: 14px 0;
  }
  hr { border: none; border-top: 1px solid #d4d9e4; margin: 24px 0; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
  th, td { border: 1px solid #d4d9e4; padding: 8px 12px; text-align: left; vertical-align: middle; }
  th { background: #f1f3f9; font-weight: 700; color: #4f46e5; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; }
  td { color: #334155; }
  span[style*="border-radius"] { display: inline-block !important; }
  code { background: #f1f5f9; border-radius: 4px; padding: 1px 5px; font-family: 'Courier New', monospace; font-size: 12px; color: #4f46e5; }
  pre { background: #1e293b; color: #e2e8f0; padding: 14px; border-radius: 8px; overflow: auto; font-size: 12px; margin: 14px 0; }
`;

export const exportToPdf = async (
  htmlContent: string,
  meta: ExportMetadata = {},
  filename = "mom.pdf"
) => {
  // Dynamically import html2canvas (avoids SSR issues)
  const html2canvas = (await import("html2canvas")).default;

  const A4_W_PX = 794;   // ~A4 at 96dpi
  const MARGIN  = 48;

  /* Build a hidden, fully styled container */
  const wrapper = document.createElement("div");
  wrapper.style.cssText = `
    position: fixed;
    top: -99999px;
    left: -99999px;
    width: ${A4_W_PX}px;
    background: #ffffff;
    padding: ${MARGIN}px;
  `;

  /* Header strip */
  const metaStr = [meta.title, meta.date, meta.location, meta.attendees].filter(Boolean).join("  •  ");
  wrapper.innerHTML = `
    <style>${EDITOR_CSS}
    /* Emoji rendering — use system emoji fonts */
    * { font-family: Calibri, 'Segoe UI', Arial, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif; }
    </style>
    ${metaStr ? `<div style="font-size:11px;color:#94a3b8;border-bottom:1px solid #e2e8f0;padding-bottom:10px;margin-bottom:18px;font-family:Calibri,Arial,sans-serif;">${esc(metaStr)}</div>` : ""}
    <div class="mom-content">${htmlContent}</div>
    <div style="margin-top:32px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:10px;color:#94a3b8;text-align:center;font-family:Calibri,Arial,sans-serif;">Generated by AntiGravity MOM Generator</div>
  `;
  document.body.appendChild(wrapper);

  try {
    /* ── 1. Measure block element positions BEFORE canvas render ── */
    const contentEl = wrapper.querySelector('.mom-content');
    const wrapperRect = wrapper.getBoundingClientRect();
    const wrapperTop = wrapperRect.top;
    const totalWrapperH = wrapperRect.height;

    const blockBoundaries: number[] = [0];

    if (contentEl) {
      const collectBounds = (parent: Element, depth = 0) => {
        for (const child of Array.from(parent.children)) {
          const tag = child.tagName.toLowerCase();
          const rect = child.getBoundingClientRect();
          const relTop = rect.top - wrapperTop;

          // Top-level and nested block elements are safe break-before points
          if (['h1','h2','h3','h4','h5','h6','p','table','ul','ol','blockquote','hr','div','section','pre'].includes(tag)) {
            if (relTop > 0) blockBoundaries.push(relTop);
          }

          // For tables, also collect row boundaries so we don't split rows
          if (tag === 'table') {
            child.querySelectorAll('tr').forEach(tr => {
              const trTop = tr.getBoundingClientRect().top - wrapperTop;
              if (trTop > 0) blockBoundaries.push(trTop);
            });
          }

          // For lists, collect item boundaries
          if (tag === 'ul' || tag === 'ol') {
            child.querySelectorAll(':scope > li').forEach(li => {
              const liTop = li.getBoundingClientRect().top - wrapperTop;
              if (liTop > 0) blockBoundaries.push(liTop);
            });
          }

          // Recurse into divs/sections (transparent wrappers)
          if (['div','section','article','main'].includes(tag) && depth < 3) {
            collectBounds(child, depth + 1);
          }
        }
      };
      collectBounds(contentEl);
    }

    // Sort and deduplicate boundaries
    const sortedBounds = [...new Set(blockBoundaries)].sort((a, b) => a - b);

    /* ── 2. Render the full canvas ── */
    const canvas = await html2canvas(wrapper, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: "#ffffff",
      logging: false,
    });

    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const pdfMargin = 28;
    const printW = pageW - pdfMargin * 2;

    // Scale factor: wrapper CSS px → PDF pts
    const pxToPt = printW / A4_W_PX;
    // Available content height per page in wrapper CSS pixels
    const pageContentPx = (pageH - pdfMargin * 2) / pxToPt;
    // html2canvas scale factor (CSS px → canvas px)
    const canvasScale = canvas.width / A4_W_PX;

    /* ── 3. Find smart page break points using block boundaries ── */
    const pageBreaks: number[] = [0];
    let nextTarget = pageContentPx;

    while (nextTarget < totalWrapperH) {
      // Find the last block boundary that fits within this page
      let bestBreak = -1;
      const pageStart = pageBreaks[pageBreaks.length - 1];

      for (let i = sortedBounds.length - 1; i >= 0; i--) {
        if (sortedBounds[i] <= nextTarget && sortedBounds[i] > pageStart + 40) {
          bestBreak = sortedBounds[i];
          break;
        }
      }

      // If no suitable block boundary found, fall back to hard cut
      // (but only if we'd otherwise get stuck in a loop)
      if (bestBreak <= pageStart + 40) {
        bestBreak = nextTarget;
      }

      pageBreaks.push(bestBreak);
      nextTarget = bestBreak + pageContentPx;
    }

    /* ── 4. Render each page as a separate canvas slice ── */
    const totalPages = pageBreaks.length;

    for (let i = 0; i < totalPages; i++) {
      if (i > 0) doc.addPage();

      const sliceTopPx = pageBreaks[i];
      const sliceBottomPx = i + 1 < totalPages ? pageBreaks[i + 1] : totalWrapperH;
      const sliceHeightPx = sliceBottomPx - sliceTopPx;

      // Source rectangle in canvas pixel coords
      const srcY = Math.round(sliceTopPx * canvasScale);
      const srcH = Math.round(sliceHeightPx * canvasScale);
      const srcW = canvas.width;

      // Create a sub-canvas for just this page's content
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = srcW;
      pageCanvas.height = Math.max(1, srcH);
      const ctx = pageCanvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, srcW, pageCanvas.height);
      if (srcH > 0) {
        ctx.drawImage(canvas, 0, srcY, srcW, srcH, 0, 0, srcW, srcH);
      }

      const pageImgData = pageCanvas.toDataURL('image/png');
      const pdfSliceH = sliceHeightPx * pxToPt;

      doc.addImage(pageImgData, 'PNG', pdfMargin, pdfMargin, printW, pdfSliceH);

      /* Page number footer */
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(`${i + 1} / ${totalPages}`, pageW / 2, pageH - 10, { align: "center" });
    }

    doc.save(filename);
  } finally {
    document.body.removeChild(wrapper);
  }
};

/* ═══════════════════════════════════════════════════════════════
   DOCX EXPORT — faithful HTML→DOCX conversion
   ═══════════════════════════════════════════════════════════════ */

const ACCENT    = "4F46E5";
const BORDER_CLR = "D4D9E4";
const HEADER_BG  = "F1F3F9";

function thinBorder(color = BORDER_CLR) {
  return { style: BorderStyle.SINGLE, size: 1, color };
}
function cellBorders() {
  return { top: thinBorder(), bottom: thinBorder(), left: thinBorder(), right: thinBorder() };
}

/* ── Inline HTML → TextRun[] (preserves bold, italic, strike, color, font) ── */
type InlineStyle = {
  bold?: boolean;
  italics?: boolean;
  strike?: boolean;
  color?: string;       // hex, no #
  font?: string;
  size?: number;        // half-points
};

/** Detect if a string contains emoji characters */
const EMOJI_RE = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F000}-\u{1F02F}\u{1F0A0}-\u{1F0FF}\u{200D}\u{20E3}\u{E0020}-\u{E007F}\u{2B50}\u{2B55}\u{231A}\u{231B}\u{23E9}-\u{23F3}\u{23F8}-\u{23FA}\u{25AA}\u{25AB}\u{25B6}\u{25C0}\u{25FB}-\u{25FE}\u{2934}\u{2935}\u{2B05}-\u{2B07}\u{3030}\u{303D}\u{3297}\u{3299}\u{1FA70}-\u{1FAFF}\u{2702}-\u{27B0}\u{1F680}-\u{1F6FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}]/u;

/** Split text into emoji and non-emoji segments for proper font handling */
function splitEmojiSegments(text: string): { text: string; isEmoji: boolean }[] {
  const segments: { text: string; isEmoji: boolean }[] = [];
  // Match runs of emoji characters (including ZWJ sequences and modifiers)
  const emojiRunRe = /(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}\u{2B50}\u{2B55}\u{231A}\u{231B}\u{23E9}-\u{23F3}\u{23F8}-\u{23FA}\u{25AA}\u{25AB}\u{25B6}\u{25C0}\u{25FB}-\u{25FE}\u{2934}\u{2935}\u{2B05}-\u{2B07}\u{3030}\u{303D}\u{3297}\u{3299}\u{2702}-\u{27B0}][\u{FE0E}\u{FE0F}]?(?:\u{200D}[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}][\u{FE0E}\u{FE0F}]?)*)+/gu;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = emojiRunRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ text: text.slice(lastIdx, match.index), isEmoji: false });
    }
    segments.push({ text: match[0], isEmoji: true });
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) {
    segments.push({ text: text.slice(lastIdx), isEmoji: false });
  }
  if (segments.length === 0 && text) {
    segments.push({ text, isEmoji: false });
  }
  return segments;
}

function parseInline(node: Node, inherited: InlineStyle = {}): TextRun[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const t = node.textContent || "";
    if (!t) return [];

    // Split text into emoji / non-emoji segments so emojis get an emoji-capable font
    if (EMOJI_RE.test(t)) {
      const segments = splitEmojiSegments(t);
      return segments.map(seg => new TextRun({
        text: seg.text,
        bold: inherited.bold,
        italics: inherited.italics,
        strike: inherited.strike,
        color: inherited.color,
        font: seg.isEmoji ? "Segoe UI Emoji" : (inherited.font || "Calibri"),
        size: inherited.size || 22,
      }));
    }

    return [new TextRun({
      text: t,
      bold: inherited.bold,
      italics: inherited.italics,
      strike: inherited.strike,
      color: inherited.color,
      font: inherited.font || "Calibri",
      size: inherited.size || 22,
    })];
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const next: InlineStyle = { ...inherited };

  /* Tag-level formatting */
  if (tag === "strong" || tag === "b")          next.bold = true;
  if (tag === "em"     || tag === "i")          next.italics = true;
  if (tag === "s"      || tag === "del" || tag === "strike") next.strike = true;
  if (tag === "code")                           { next.font = "Courier New"; next.size = 20; }

  /* Inline style overrides */
  const styleAttr = el.getAttribute("style") || "";
  if (styleAttr) {
    /* color */
    const colM = styleAttr.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
    if (colM) {
      const raw = colM[1].trim();
      const hex = cssColorToHex(raw);
      if (hex) next.color = hex;
    }
    /* font-family */
    const ffM = styleAttr.match(/font-family\s*:\s*([^;]+)/i);
    if (ffM) {
      const ff = ffM[1].replace(/['"]/g, "").split(",")[0].trim();
      if (ff) next.font = ff;
    }
    /* font-size */
    const fsM = styleAttr.match(/font-size\s*:\s*(\d+(?:\.\d+)?)(px|pt|em)?/i);
    if (fsM) {
      const val = parseFloat(fsM[1]);
      const unit = (fsM[2] || "px").toLowerCase();
      let pts = val;
      if (unit === "px") pts = val * 0.75;
      if (unit === "em") pts = val * 11;
      next.size = Math.round(pts * 2); // half-points
    }
    /* bold/italic via font-weight/style */
    if (/font-weight\s*:\s*(bold|700|800|900)/i.test(styleAttr)) next.bold = true;
    if (/font-style\s*:\s*italic/i.test(styleAttr))               next.italics = true;
  }

  const runs: TextRun[] = [];
  el.childNodes.forEach(c => runs.push(...parseInline(c, next)));
  return runs;
}

/** Convert a CSS colour string (named, hex, rgb) to a 6-char hex string (no #) */
function cssColorToHex(css: string): string | null {
  css = css.trim().toLowerCase();
  /* hex shorthand */
  const h3 = css.match(/^#([0-9a-f]{3})$/);
  if (h3) return h3[1].split("").map(c => c + c).join("").toUpperCase();
  const h6 = css.match(/^#([0-9a-f]{6})$/);
  if (h6) return h6[1].toUpperCase();
  /* rgb(r,g,b) */
  const rgb = css.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  if (rgb) return [rgb[1], rgb[2], rgb[3]].map(v => parseInt(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  /* common named colours */
  const NAMED: Record<string, string> = {
    black: "000000", white: "FFFFFF", red: "FF0000", green: "008000",
    blue: "0000FF", yellow: "FFFF00", orange: "FFA500", purple: "800080",
    gray: "808080", grey: "808080", indigo: "4F46E5",
  };
  return NAMED[css] ?? null;
}

/* ── Build a DOCX Table from an <table> element (badge-aware) ── */
function buildDocxTable(tableEl: Element): Table {
  const rows: TableRow[] = [];
  tableEl.querySelectorAll("tr").forEach((tr, rowIdx) => {
    const isHeader = tr.closest("thead") !== null || (rowIdx === 0 && tr.querySelector("th") !== null);
    const cells: TableCell[] = [];
    tr.querySelectorAll("th, td").forEach(cell => {
      const badge = getBadge(cell as Element);
      const paraChildren = badge
        ? [new TextRun({ text: badge.label, bold: true, font: "Calibri", size: 18, color: hexOf(badge.fg) })]
        : parseInline(cell, isHeader ? { bold: true, color: ACCENT } : {});

      const shading = badge
        ? { type: ShadingType.SOLID, color: hexOf(badge.bg), fill: hexOf(badge.bg) }
        : isHeader
          ? { type: ShadingType.SOLID, color: HEADER_BG, fill: HEADER_BG }
          : undefined;

      cells.push(new TableCell({
        children: [new Paragraph({
          children: paraChildren,
          spacing: { before: 60, after: 60 },
          alignment: badge ? AlignmentType.CENTER : undefined,
        })],
        borders: cellBorders(),
        shading,
        verticalAlign: "center" as never,
      }));
    });
    if (cells.length) rows.push(new TableRow({ children: cells, cantSplit: true }));
  });

  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
  });
}

/* ── Recursively build DOCX children from HTML ── */
function buildDocxChildren(html: string): (Paragraph | Table)[] {
  const container = document.createElement("div");
  container.innerHTML = html;
  const out: (Paragraph | Table)[] = [];

  /* Track whether we just added a block so we don't double-space */
  const walk = (el: Element) => {
    const tag = el.tagName.toLowerCase();

    switch (tag) {
      /* ── Headings — keepNext prevents orphaning a heading at the bottom of a page ── */
      case "h1":
        out.push(new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 280, after: 120 },
          keepNext: true,
          keepLines: true,
          children: parseInline(el, { bold: true, size: 44, color: "0F172A" }),
        }));
        out.push(new Paragraph({
          spacing: { after: 180 },
          keepNext: true,
          border: { bottom: { style: BorderStyle.SINGLE, size: 2, color: ACCENT, space: 4 } },
          children: [],
        }));
        break;

      case "h2":
        out.push(new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 320, after: 120 },
          keepNext: true,
          keepLines: true,
          children: parseInline(el, { bold: true, size: 32, color: ACCENT }),
        }));
        break;

      case "h3":
        out.push(new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 200, after: 80 },
          keepNext: true,
          keepLines: true,
          children: parseInline(el, { bold: true, size: 26, color: "1E293B" }),
        }));
        break;

      case "h4":
      case "h5":
      case "h6":
        out.push(new Paragraph({
          spacing: { before: 160, after: 60 },
          keepNext: true,
          keepLines: true,
          children: parseInline(el, { bold: true, size: 22, color: "334155" }),
        }));
        break;

      /* ── Paragraph — keepLines prevents a paragraph from splitting across pages ── */
      case "p": {
        const children = parseInline(el);
        if (children.length > 0) {
          // Detect callout/decision boxes (styled divs with background-color, like 💡 Decision)
          const elStyle = (el as HTMLElement).getAttribute("style") || "";
          const isCallout = elStyle.includes("background") && elStyle.includes("border");

          if (isCallout) {
            // Parse background color from inline style
            const bgMatch = elStyle.match(/background(?:-color)?\s*:\s*([^;]+)/i);
            const borderMatch = elStyle.match(/border-left\s*:\s*[^;]*?(#[0-9a-fA-F]{3,6}|rgb[^)]+\))/i);
            const bgHex = bgMatch ? cssColorToHex(bgMatch[1].trim()) : null;
            const borderHex = borderMatch ? cssColorToHex(borderMatch[1].trim()) : null;

            out.push(new Paragraph({
              spacing: { before: 120, after: 120 },
              keepLines: true,
              keepNext: false,
              indent: { left: convertInchesToTwip(0.2) },
              border: { left: { style: BorderStyle.SINGLE, size: 8, color: borderHex || ACCENT, space: 8 } },
              shading: bgHex ? { type: ShadingType.SOLID, color: bgHex, fill: bgHex } : undefined,
              children,
            }));
          } else {
            out.push(new Paragraph({ spacing: { before: 40, after: 80 }, keepLines: true, children }));
          }
        }
        break;
      }

      /* ── Embedded image ── */
      case "img": {
        const imgEl = el as HTMLImageElement;
        const src = imgEl.getAttribute("src") || "";
        if (src.startsWith("data:image")) {
          try {
            const [header, b64] = src.split(",");
            const mime = (header.match(/data:([^;]+)/) || [])[1] || "image/png";
            const ext = mime.split("/")[1] === "jpeg" ? "jpg" : mime.split("/")[1];
            const binary = atob(b64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            out.push(new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 120, after: 120 },
              children: [new ImageRun({
                data: bytes.buffer,
                transformation: { width: 420, height: 315 },
                type: ext as never,
              })],
            }));
          } catch {
            /* fallback: italic placeholder */
            out.push(new Paragraph({ spacing: { before: 40, after: 40 }, children: [new TextRun({ text: `[Image: ${imgEl.alt || "embedded"}]`, italics: true, color: "94A3B8", font: "Calibri", size: 20 })] }));
          }
        }
        break;
      }

      /* ── Table ── */
      case "table":
        out.push(buildDocxTable(el));
        out.push(new Paragraph({ spacing: { before: 80, after: 80 }, children: [] }));
        break;

      /* ── Lists ── */
      case "ul":
      case "ol": {
        const listEls = el.querySelectorAll(":scope > li");
        listEls.forEach((li, idx) => {
          const marker = tag === "ul"
            ? new TextRun({ text: "•  ", bold: true, color: ACCENT, font: "Calibri", size: 22 })
            : new TextRun({ text: `${idx + 1}.  `, bold: true, color: ACCENT, font: "Calibri", size: 22 });

          /* Check if li contains a nested list */
          const nestedList = li.querySelector("ul, ol");
          const liContent = li.cloneNode(true) as Element;
          if (nestedList) (liContent.querySelector("ul, ol") as Element | null)?.remove();

          out.push(new Paragraph({
            spacing: { before: 20, after: 20 },
            indent: { left: convertInchesToTwip(0.4) },
            children: [marker, ...parseInline(liContent)],
          }));

          /* Recurse into nested list with deeper indent */
          if (nestedList) {
            nestedList.querySelectorAll(":scope > li").forEach((nli, nidx) => {
              const nmarker = nestedList.tagName.toLowerCase() === "ul"
                ? new TextRun({ text: "◦  ", bold: true, color: ACCENT, font: "Calibri", size: 20 })
                : new TextRun({ text: `${String.fromCharCode(97 + nidx)}.  `, bold: true, color: ACCENT, font: "Calibri", size: 20 });
              out.push(new Paragraph({
                spacing: { before: 14, after: 14 },
                indent: { left: convertInchesToTwip(0.8) },
                children: [nmarker, ...parseInline(nli)],
              }));
            });
          }
        });
        break;
      }

      /* ── Blockquote — keepLines prevents splitting across pages ── */
      case "blockquote":
        out.push(new Paragraph({
          indent: { left: convertInchesToTwip(0.3) },
          border: { left: { style: BorderStyle.SINGLE, size: 6, color: ACCENT, space: 8 } },
          spacing: { before: 100, after: 100 },
          keepLines: true,
          children: parseInline(el, { italics: true, color: "64748B" }),
        }));
        break;

      /* ── Horizontal rule ── */
      case "hr":
        out.push(new Paragraph({
          spacing: { before: 180, after: 180 },
          border: { bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER_CLR, space: 1 } },
          children: [],
        }));
        break;

      /* ── Div / section — detect callout boxes, otherwise recurse transparently ── */
      case "div":
      case "section":
      case "article":
      case "main": {
        const divStyle = (el as HTMLElement).getAttribute("style") || "";
        const isCalloutDiv = divStyle.includes("background") && (divStyle.includes("border") || divStyle.includes("padding"));

        if (isCalloutDiv && el.children.length <= 3) {
          // Render as a styled callout block (e.g. Decision boxes, Outcome boxes)
          const bgMatch = divStyle.match(/background(?:-color)?\s*:\s*([^;]+)/i);
          const borderMatch = divStyle.match(/border-left\s*:\s*[^;]*?(#[0-9a-fA-F]{3,6}|rgb[^)]+\))/i);
          const bgHex = bgMatch ? cssColorToHex(bgMatch[1].trim()) : null;
          const borderHex = borderMatch ? cssColorToHex(borderMatch[1].trim()) : null;

          out.push(new Paragraph({
            spacing: { before: 120, after: 120 },
            keepLines: true,
            indent: { left: convertInchesToTwip(0.2) },
            border: { left: { style: BorderStyle.SINGLE, size: 8, color: borderHex || ACCENT, space: 8 } },
            shading: bgHex ? { type: ShadingType.SOLID, color: bgHex, fill: bgHex } : undefined,
            children: parseInline(el),
          }));
        } else {
          Array.from(el.children).forEach(walk);
        }
        break;
      }

      /* ── Pre / code block ── */
      case "pre":
        out.push(new Paragraph({
          spacing: { before: 100, after: 100 },
          shading: { type: ShadingType.SOLID, color: "1E293B", fill: "1E293B" },
          children: [new TextRun({ text: el.textContent || "", font: "Courier New", size: 18, color: "E2E8F0" })],
        }));
        break;

      default:
        /* Unknown block wrappers — recurse into children */
        if (el.children.length > 0) {
          Array.from(el.children).forEach(walk);
        } else if ((el.textContent || "").trim()) {
          out.push(new Paragraph({
            spacing: { before: 40, after: 80 },
            children: parseInline(el),
          }));
        }
    }
  };

  Array.from(container.children).forEach(walk);

  if (out.length === 0) {
    out.push(new Paragraph({ children: [new TextRun({ text: container.textContent || "", font: "Calibri", size: 22 })] }));
  }
  return out;
}

export const exportToDocx = async (
  htmlContent: string,
  filename = "mom.docx",
  meta: ExportMetadata = {}
) => {
  const doc = new Document({
    numbering: { config: [] },
    styles: {
      default: {
        document: { run: { font: "Calibri", size: 22, color: "334155" } },
        heading1:  { run: { font: "Calibri", size: 44, bold: true, color: "0F172A" } },
        heading2:  { run: { font: "Calibri", size: 32, bold: true, color: ACCENT } },
        heading3:  { run: { font: "Calibri", size: 26, bold: true, color: "1E293B" } },
      },
    },
    sections: [{
      properties: {
        page: {
          margin: {
            top:    convertInchesToTwip(0.9),
            bottom: convertInchesToTwip(0.8),
            left:   convertInchesToTwip(1.0),
            right:  convertInchesToTwip(1.0),
          },
        },
      },
      headers: {
        default: new Header({
          children: [new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [
              new TextRun({ text: meta.title || "Minutes of Meeting", font: "Calibri", size: 16, color: "94A3B8", italics: true }),
              new TextRun({ text: meta.date ? `  •  ${meta.date}` : "", font: "Calibri", size: 16, color: "94A3B8" }),
            ],
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ children: [PageNumber.CURRENT], font: "Calibri", size: 16, color: "94A3B8" }),
              new TextRun({ text: "  /  ", font: "Calibri", size: 16, color: "94A3B8" }),
              new TextRun({ children: [PageNumber.TOTAL_PAGES], font: "Calibri", size: 16, color: "94A3B8" }),
            ],
          })],
        }),
      },
      children: buildDocxChildren(htmlContent),
    }],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, filename);
};

/* ═══════════════════════════════════════════════════════════════
   HTML EXPORT (self-contained, pixel-perfect preview)
   ═══════════════════════════════════════════════════════════════ */

export const exportToHtml = (htmlContent: string, meta: ExportMetadata = {}, filename = "mom.html") => {
  const metaStr = [meta.title && `<strong>${esc(meta.title)}</strong>`, meta.date, meta.location, meta.attendees && `Attendees: ${esc(meta.attendees)}`].filter(Boolean).join(" &nbsp;·&nbsp; ");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(meta.title || "Minutes")}</title>
<style>
${EDITOR_CSS}
body { max-width: 820px; margin: 48px auto; padding: 0 36px; }
.meta { color: #94a3b8; font-size: 12px; margin-bottom: 24px; padding-bottom: 12px; border-bottom: 1px solid #e2e8f0; }
.footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 11px; text-align: center; }
@media print { body { margin: 0; padding: 20px; } }
</style></head><body>
${metaStr ? `<div class="meta">${metaStr}</div>` : ""}
${htmlContent}
<div class="footer">Generated by AntiGravity MOM Generator</div>
</body></html>`;
  triggerDownload(new Blob([html], { type: "text/html" }), filename);
};

/* ═══════════════════════════════════════════════════════════════
   MARKDOWN EXPORT
   ═══════════════════════════════════════════════════════════════ */

export const exportToMarkdown = (htmlContent: string, filename = "mom.md") => {
  const tmp = document.createElement("div");
  tmp.innerHTML = htmlContent;

  const walk = (el: Element): string => {
    const tag = el.tagName.toLowerCase();
    const kids = Array.from(el.childNodes).map(n => {
      if (n.nodeType === Node.TEXT_NODE) return n.textContent || "";
      if (n.nodeType === Node.ELEMENT_NODE) return walk(n as Element);
      return "";
    }).join("");
    switch (tag) {
      case "h1": return `\n# ${kids}\n\n`;
      case "h2": return `\n## ${kids}\n\n`;
      case "h3": return `\n### ${kids}\n\n`;
      case "h4": return `\n#### ${kids}\n\n`;
      case "strong": case "b": return `**${kids}**`;
      case "em": case "i": return `*${kids}*`;
      case "s": case "del": return `~~${kids}~~`;
      case "code": return `\`${kids}\``;
      case "blockquote": return `\n> ${kids.trim()}\n\n`;
      case "hr": return `\n---\n\n`;
      case "br": return `\n`;
      case "ul": return "\n" + Array.from(el.children).map(li => `- ${walk(li).trim()}`).join("\n") + "\n\n";
      case "ol": return "\n" + Array.from(el.children).map((li, i) => `${i + 1}. ${walk(li).trim()}`).join("\n") + "\n\n";
      case "li": return kids;
      case "p": return `\n${kids}\n\n`;
      case "a": return `[${kids}](${(el as HTMLAnchorElement).href})`;
      case "img": return `![${(el as HTMLImageElement).alt || "image"}](${(el as HTMLImageElement).src})\n\n`;
      case "table": {
        const rows = el.querySelectorAll("tr");
        let md = "\n";
        rows.forEach((tr, ri) => {
          const cells = tr.querySelectorAll("th, td");
          md += "| " + Array.from(cells).map(c => textOf(c as Element).replace(/\|/g, "\\|")).join(" | ") + " |\n";
          if (ri === 0) md += "| " + Array.from(cells).map(() => "---").join(" | ") + " |\n";
        });
        return md + "\n";
      }
      default: return kids;
    }
  };

  const md = Array.from(tmp.children).map(walk).join("").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  triggerDownload(new Blob([md], { type: "text/markdown" }), filename);
};
