import {
  AlignmentType, BorderStyle, CheckBox, Document, ExternalHyperlink, Footer, Header, HeadingLevel, ImageRun, LevelFormat, Packer,
  PageNumber, Paragraph, ParagraphChild, ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx';
import { DocNode } from '../../../core/scripts/script';
import { CUE_PRINT, TextFormat, cueText, eventDate, formatOf } from './formatting';
import type { ScriptExport } from './export';

type Block = Paragraph | Table;
type ParagraphOptions = Exclude<ConstructorParameters<typeof Paragraph>[0], string>;

/** Content width of an A4 page with 2 cm margins: twips for tables, pixels for pictures. */
const MARGIN = 1134;
const WIDTH = 11906 - 2 * MARGIN;
const MAX_PIXELS = 640;
const FONTS: Record<TextFormat['font'], string> = { Roboto: 'Calibri', Helvetica: 'Arial', Times: 'Times New Roman', Courier: 'Courier New' };
const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
const HEADING_SIZES = [48, 36, 29];
const ALIGN: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED,
};
const LEVELS = [0, 1, 2, 3, 4, 5];

export async function docxBlob(script: ScriptExport): Promise<Blob> {
  const context: Context = { orderedLists: 0, starts: [] };
  const children = await blocks(script.doc.content ?? [], context, {});
  const small = (text: string) => new TextRun({ text, size: 18, color: '5F6368' });
  return Packer.toBlob(new Document({
    title: script.title,
    creator: 'webpresenter',
    styles: {
      default: { document: { run: { font: 'Calibri', size: 24 }, paragraph: { spacing: { after: 140, line: 300 } } } },
    },
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: LEVELS.map((level) => ({
            level, format: LevelFormat.BULLET, text: level % 2 ? '◦' : '•',
            style: { paragraph: { indent: { left: 500 * (level + 1), hanging: 280 } } },
          })),
        },
        // Each ordered list counts by itself.
        ...context.starts.map((start, i) => ({
          reference: `numbers-${i}`,
          levels: LEVELS.map((level) => ({
            level, format: LevelFormat.DECIMAL, text: `%${level + 1}.`, start: start,
            style: { paragraph: { indent: { left: 500 * (level + 1), hanging: 360 } } },
          })),
        })),
      ],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
      headers: { default: new Header({ children: [new Paragraph({ children: [small([script.title, eventDate(script.startsAt)].filter(Boolean).join('  ·  '))] })] }) },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ size: 18, color: '5F6368', children: [PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES] })],
          })],
        }),
      },
      children,
    }],
  }));
}

interface Context {
  orderedLists: number;
  starts: number[];
}

/** @param base paragraph options of the surroundings (a note's shading, a quote's indent) */
async function blocks(nodes: DocNode[], context: Context, base: Partial<ParagraphOptions>): Promise<Block[]> {
  const out: Block[] = [];
  for (const node of nodes) {
    out.push(...(await block(node, context, base)));
  }
  return out;
}

async function block(node: DocNode, context: Context, base: Partial<ParagraphOptions>): Promise<Block[]> {
  switch (node.type) {
    case 'paragraph':
    case 'heading': {
      const level = node.type === 'heading' ? Number(node.attrs?.['level'] ?? 1) : 0;
      const spacing = Number(node.attrs?.['lineHeight']);
      return [new Paragraph({
        ...base,
        children: inline(node, level ? { bold: true, size: HEADING_SIZES[level - 1], color: '1F1F1F' } : {}),
        alignment: ALIGN[String(node.attrs?.['textAlign'])],
        ...(level ? { heading: HEADINGS[level - 1], keepNext: true, spacing: { before: 240, after: 120 } } : {}),
        ...(spacing ? { spacing: { after: 140, line: Math.round(spacing * 200) } } : {}),
      })];
    }
    case 'bulletList':
      return list(node, context, base, 'bullets');
    case 'orderedList': {
      context.starts.push(Number(node.attrs?.['start'] ?? 1));
      return list(node, context, base, `numbers-${context.orderedLists++}`);
    }
    case 'taskList': {
      const out: Block[] = [];
      for (const item of node.content ?? []) {
        const [first, ...rest] = item.content ?? [];
        out.push(new Paragraph({
          ...base, spacing: { after: 60 },
          children: [new CheckBox({ checked: !!item.attrs?.['checked'], checkedState: { value: '2612', font: 'MS Gothic' }, uncheckedState: { value: '2610', font: 'MS Gothic' } }),
            new TextRun(' '), ...(first ? inline(first, {}) : [])],
        }), ...(await blocks(rest, context, { ...base, indent: { left: 360 } })));
      }
      return out;
    }
    case 'blockquote':
      return blocks(node.content ?? [], context, {
        ...base, indent: { left: 360 }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: 'DADCE0', space: 10 } },
      });
    case 'note': {
      const style: Partial<ParagraphOptions> = {
        ...base, shading: { type: ShadingType.CLEAR, fill: 'FBF3DC' }, border: { left: { style: BorderStyle.SINGLE, size: 24, color: 'E0A100', space: 8 } },
      };
      return [
        new Paragraph({ ...style, spacing: { after: 0 }, keepNext: true, children: [new TextRun({ text: 'Nota para a equipe', size: 18, bold: true, color: '5F6368' })] }),
        ...(await blocks(node.content ?? [], context, style)),
      ];
    }
    case 'horizontalRule':
      return [new Paragraph({ ...base, children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'BDC1C6', space: 1 } } })];
    case 'pageBreak':
      return [new Paragraph({ children: [new TextRun({ break: 0 })], pageBreakBefore: true, spacing: { after: 0, line: 20 } })];
    case 'image': {
      const picture = await imageRun(String(node.attrs?.['src'] ?? ''));
      return picture ? [new Paragraph({ ...base, children: [picture] })] : [];
    }
    case 'table':
      return [await table(node, context), new Paragraph({ children: [], spacing: { after: 60 } })];
    case 'cue': {
      const cue = cueText(node);
      const [line, fill] = CUE_PRINT[cue.kind].map((c) => c.slice(1).toUpperCase());
      const scene = cue.kind === 'SCENE';
      return [new Paragraph({
        heading: scene ? HeadingLevel.HEADING_2 : undefined,
        keepNext: scene,
        keepLines: true,
        spacing: scene ? { before: 300, after: 160 } : { before: 80, after: 160 },
        shading: { type: ShadingType.CLEAR, fill },
        border: { left: { style: BorderStyle.SINGLE, size: 24, color: line, space: 8 } },
        children: [
          new TextRun({ text: `${cue.label.toUpperCase()}  `, bold: true, size: scene ? 20 : 18, color: line }),
          new TextRun({ text: cue.title, bold: true, size: scene ? 32 : 23, color: '1F1F1F' }),
          ...(cue.detail ? [new TextRun({ text: `  ${cue.detail}`, size: 20, bold: false, color: '5F6368' })] : []),
        ],
      })];
    }
    default:
      return [];
  }
}

async function list(node: DocNode, context: Context, base: Partial<ParagraphOptions>, reference: string, level = 0): Promise<Block[]> {
  const out: Block[] = [];
  for (const item of node.content ?? []) {
    let first = true;
    for (const child of item.content ?? []) {
      if (child.type === node.type) {
        out.push(...(await list(child, context, base, reference, Math.min(level + 1, LEVELS.length - 1))));
      } else if (child.type === 'paragraph' && first) {
        out.push(new Paragraph({ ...base, children: inline(child, {}), numbering: { reference, level }, spacing: { after: 60 } }));
      } else {
        out.push(...(await block(child, context, { ...base, indent: { left: 500 * (level + 1) } })));
      }
      first = false;
    }
  }
  return out;
}

async function table(node: DocNode, context: Context): Promise<Table> {
  const rows: TableRow[] = [];
  for (const row of node.content ?? []) {
    const cells: TableCell[] = [];
    for (const cell of row.content ?? []) {
      cells.push(new TableCell({
        children: await blocks(cell.content ?? [], context, { spacing: { after: 0 } }),
        columnSpan: Number(cell.attrs?.['colspan'] ?? 1),
        rowSpan: Number(cell.attrs?.['rowspan'] ?? 1),
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
        shading: cell.type === 'tableHeader' ? { type: ShadingType.CLEAR, fill: 'F1F3F4' } : undefined,
      }));
    }
    rows.push(new TableRow({ children: cells, cantSplit: true }));
  }
  const columns = Math.max(1, ...(node.content ?? []).map((r) => (r.content ?? []).reduce((n, c) => n + Number(c.attrs?.['colspan'] ?? 1), 0)));
  return new Table({ rows, width: { size: WIDTH, type: WidthType.DXA }, columnWidths: new Array(columns).fill(Math.floor(WIDTH / columns)) });
}

function inline(node: DocNode, base: { bold?: boolean; size?: number; color?: string }): ParagraphChild[] {
  return (node.content ?? []).map((n): ParagraphChild => {
    if (n.type === 'hardBreak') {
      return new TextRun({ break: 1 });
    }
    const f = formatOf(n);
    const run = new TextRun({
      text: n.text ?? '',
      font: f.font === 'Roboto' ? undefined : FONTS[f.font],
      bold: f.bold || base.bold,
      italics: f.italic,
      strike: f.strike,
      underline: f.underline || f.link ? {} : undefined,
      color: (f.color ?? (f.link ? '#0b57d0' : null))?.slice(1) ?? base.color,
      size: f.size ? Math.round(f.size * 2) : base.size,
      shading: f.highlight ? { type: ShadingType.CLEAR, fill: f.highlight.slice(1) } : undefined,
    });
    return f.link ? new ExternalHyperlink({ link: f.link, children: [run] }) : run;
  });
}

async function imageRun(src: string): Promise<ImageRun | null> {
  const type = src.match(/^data:image\/(png|jpe?g|gif|bmp);/)?.[1];
  if (!type) {
    return null;
  }
  const data = await (await fetch(src)).arrayBuffer();
  const bitmap = await createImageBitmap(new Blob([data]));
  const scale = Math.min(1, MAX_PIXELS / bitmap.width);
  const transformation = { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) };
  bitmap.close();
  return new ImageRun({ type: type === 'jpeg' ? 'jpg' : (type as 'png' | 'jpg' | 'gif' | 'bmp'), data, transformation });
}
