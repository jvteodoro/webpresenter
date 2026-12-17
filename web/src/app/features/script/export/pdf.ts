import { DocNode } from '../../../core/scripts/script';
import { CUE_PRINT, cueText, eventDate, formatOf } from './formatting';
import type { ScriptExport } from './export';

/** pdfmake's document description; the parts used here. */
type Content = Record<string, unknown> | string;

interface PdfMake {
  addFontContainer(container: unknown): void;
  addVirtualFileSystem(files: unknown): void;
  addFonts(fonts: unknown): void;
  createPdf(definition: unknown): { getBlob(): Promise<Blob>; print(win?: Window | null): Promise<void> };
}

/** A4 with 2 cm margins, in points. */
const MARGIN = 56;
const WIDTH = 595 - 2 * MARGIN;
const BASE_SIZE = 12;
const HEADING_SIZES = [24, 18, 14.5];

export async function pdfBlob(script: ScriptExport): Promise<Blob> {
  return (await pdfMake()).createPdf(definition(script)).getBlob();
}

export async function printPdf(script: ScriptExport, printWindow: Window | null): Promise<void> {
  await (await pdfMake()).createPdf(definition(script)).print(printWindow);
}

let loaded: Promise<PdfMake> | null = null;

function pdfMake(): Promise<PdfMake> {
  return (loaded ??= (async () => {
    const [main, roboto, helvetica, times, courier] = await Promise.all([
      import('pdfmake/build/pdfmake'),
      import('pdfmake/build/vfs_fonts'),
      import('pdfmake/build/standard-fonts/Helvetica'),
      import('pdfmake/build/standard-fonts/Times'),
      import('pdfmake/build/standard-fonts/Courier'),
    ]);
    const value = (m: unknown) => (m as { default?: unknown }).default ?? m;
    const pdf = value(main) as PdfMake;
    pdf.addVirtualFileSystem(value(roboto));
    [helvetica, times, courier].forEach((font) => pdf.addFontContainer(value(font)));
    return pdf;
  })());
}

export function definition(script: ScriptExport): Record<string, unknown> {
  const date = eventDate(script.startsAt);
  return {
    pageSize: 'A4',
    pageMargins: [MARGIN, MARGIN + 8, MARGIN, MARGIN],
    info: { title: script.title },
    defaultStyle: { font: 'Roboto', fontSize: BASE_SIZE, lineHeight: 1.25, color: '#1f1f1f' },
    header: { text: [script.title, date].filter(Boolean).join('  ·  '), fontSize: 9, color: '#5f6368', margin: [MARGIN, 28, MARGIN, 0] },
    footer: (page: number, pages: number) => ({ text: `${page} / ${pages}`, alignment: 'center', fontSize: 9, color: '#5f6368', margin: [0, 20, 0, 0] }),
    content: blocks(script.doc.content ?? [], WIDTH),
    // A scene or heading at the very end of a page goes to the next, with what it introduces.
    pageBreakBefore: (node: { headlineLevel?: number; startPosition?: { verticalRatio: number } }) =>
      !!node.headlineLevel && (node.startPosition?.verticalRatio ?? 0) > 0.87,
  };
}

function blocks(nodes: DocNode[], width: number): Content[] {
  const out: Content[] = [];
  let newPage = false;
  for (const node of nodes) {
    if (node.type === 'pageBreak') {
      newPage = true;
      continue;
    }
    const content = block(node, width);
    // On what comes next: an empty line of its own could not fit and leave a blank page.
    if (newPage && content.length && typeof content[0] === 'object') {
      content[0]['pageBreak'] = 'before';
      newPage = false;
    }
    out.push(...content);
  }
  return out;
}

function block(node: DocNode, width: number): Content[] {
  switch (node.type) {
    case 'paragraph':
    case 'heading': {
      const level = node.type === 'heading' ? Number(node.attrs?.['level'] ?? 1) : 0;
      const spacing = Number(node.attrs?.['lineHeight']);
      const size = level ? HEADING_SIZES[level - 1] : undefined;
      return [{
        text: inline(node),
        alignment: node.attrs?.['textAlign'] ?? 'left',
        margin: level ? [0, 8, 0, 5] : [0, 0, 0, 7],
        // The font's own line already has some space: 1.5 on screen is about 1.25 here.
        ...(spacing ? { lineHeight: spacing / 1.2 } : {}),
        ...(size ? { fontSize: size, bold: true, headlineLevel: 1 } : {}),
      }];
    }
    case 'bulletList':
      return [{ ul: items(node, width), margin: [0, 0, 0, 7] }];
    case 'orderedList':
      return [{ ol: items(node, width), start: Number(node.attrs?.['start'] ?? 1), margin: [0, 0, 0, 7] }];
    case 'taskList':
      return (node.content ?? []).map((item) => ({
        columns: [
          { width: 18, canvas: [
            { type: 'rect', x: 0, y: 2, w: 9, h: 9, lineColor: '#5f6368', lineWidth: 1 },
            ...(item.attrs?.['checked'] ? [{ type: 'polyline', lineWidth: 1.5, lineColor: '#1f1f1f', points: [{ x: 2, y: 6 }, { x: 4, y: 9 }, { x: 8, y: 3 }] }] : []),
          ] },
          { width: '*', stack: tight(blocks(item.content ?? [], width - 18), 2) },
        ],
      }));
    case 'blockquote':
      return [boxed(blocks(node.content ?? [], width - 20), '#dadce0', null)];
    case 'note':
      return [boxed([{ text: 'Nota para a equipe', fontSize: 9, color: '#5f6368', bold: true }, ...blocks(node.content ?? [], width - 20)], '#e0a100', '#fbf3dc')];
    case 'horizontalRule':
      return [{ canvas: [{ type: 'line', x1: 0, y1: 0, x2: width, y2: 0, lineWidth: 0.7, lineColor: '#bdc1c6' }], margin: [0, 8, 0, 10] }];
    case 'image':
      return [{ image: node.attrs?.['src'], fit: [width, 500], margin: [0, 2, 0, 8] }];
    case 'table':
      return [table(node, width)];
    case 'cue': {
      const cue = cueText(node);
      const [line, fill] = CUE_PRINT[cue.kind];
      const scene = cue.kind === 'SCENE';
      return [{
        ...boxed([{
          text: [
            { text: `${cue.label.toUpperCase()}  `, fontSize: scene ? 10 : 9, bold: true, color: line },
            { text: cue.title, bold: true, fontSize: scene ? 16 : 11.5 },
            ...(cue.detail ? [{ text: `  ${cue.detail}`, fontSize: scene ? 11 : 10, color: '#5f6368' }] : []),
          ],
        }], line, fill),
        margin: scene ? [0, 14, 0, 8] : [0, 4, 0, 9],
        ...(scene ? { headlineLevel: 1 } : {}),
      }];
    }
    default:
      return [];
  }
}

/** Without the space after the last block, for what is inside a box, a cell or a list item. */
function tight(content: Content[], after = 0): Content[] {
  const last = content.at(-1);
  if (typeof last === 'object' && Array.isArray(last['margin'])) {
    last['margin'] = [...last['margin'].slice(0, 3), after];
  }
  return content;
}

function items(list: DocNode, width: number): Content[] {
  return (list.content ?? []).map((item) => ({ stack: tight(blocks(item.content ?? [], width - 18), 2) }));
}

/** Content with a coloured line on the left, kept on one page. */
function boxed(content: Content[], line: string, fill: string | null): Record<string, unknown> {
  return {
    table: { widths: ['*'], body: [[{ stack: tight(content), fillColor: fill }]], dontBreakRows: true },
    layout: {
      hLineWidth: () => 0,
      vLineWidth: (i: number) => (i === 0 ? 3 : 0),
      vLineColor: () => line,
      paddingLeft: () => 10,
      paddingRight: () => 8,
      paddingTop: () => 5,
      paddingBottom: () => 5,
    },
    margin: [0, 0, 0, 7],
  };
}

/** pdfmake wants an empty cell wherever a merged one extends. */
function table(node: DocNode, width: number): Content {
  const rows = node.content ?? [];
  const columns = Math.max(1, ...rows.map((r) => (r.content ?? []).reduce((n, c) => n + Number(c.attrs?.['colspan'] ?? 1), 0)));
  const body: Content[][] = rows.map(() => new Array<Content>(columns));
  rows.forEach((row, y) => {
    let x = 0;
    for (const cell of row.content ?? []) {
      while (body[y][x]) {
        x++;
      }
      const [colSpan, rowSpan] = [Number(cell.attrs?.['colspan'] ?? 1), Number(cell.attrs?.['rowspan'] ?? 1)];
      for (let dy = 0; dy < rowSpan && y + dy < rows.length; dy++) {
        for (let dx = 0; dx < colSpan && x + dx < columns; dx++) {
          body[y + dy][x + dx] = {};
        }
      }
      const header = cell.type === 'tableHeader';
      body[y][x] = {
        stack: tight(blocks(cell.content ?? [], (width * colSpan) / columns - 10), 2), colSpan, rowSpan: Math.min(rowSpan, rows.length - y),
        ...(header ? { bold: true, fillColor: '#f1f3f4' } : {}),
      };
      x += colSpan;
    }
    for (let i = 0; i < columns; i++) {
      body[y][i] ??= {};
    }
  });
  return {
    table: { widths: new Array(columns).fill('*'), body },
    layout: { hLineColor: () => '#bdc1c6', vLineColor: () => '#bdc1c6', hLineWidth: () => 0.7, vLineWidth: () => 0.7 },
    margin: [0, 2, 0, 9],
  };
}

function inline(node: DocNode): Content[] {
  const parts = (node.content ?? []).map((n): Content => {
    if (n.type === 'hardBreak') {
      return '\n';
    }
    const f = formatOf(n);
    const decoration = [f.underline || f.link ? 'underline' : null, f.strike ? 'lineThrough' : null].filter(Boolean);
    return {
      text: n.text ?? '',
      font: f.font,
      ...(f.bold ? { bold: true } : {}),
      ...(f.italic ? { italics: true } : {}),
      ...(decoration.length ? { decoration } : {}),
      ...(f.color || f.link ? { color: f.color ?? '#0b57d0' } : {}),
      ...(f.highlight ? { background: f.highlight } : {}),
      ...(f.link ? { link: f.link } : {}),
      ...(f.size ? { fontSize: f.size } : {}),
    };
  });
  return parts.length ? parts : [' '];
}
