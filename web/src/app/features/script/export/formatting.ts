import { CUE_KINDS, CueAttrs, CueKind, DocNode, cueDetail } from '../../../core/scripts/script';

/** Formatting of a piece of text, from its marks. */
export interface TextFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** "#rrggbb" */
  color: string | null;
  highlight: string | null;
  link: string | null;
  /** Points. */
  size: number | null;
  font: 'Roboto' | 'Helvetica' | 'Times' | 'Courier';
}

export function formatOf(node: DocNode): TextFormat {
  const mark = (type: string) => node.marks?.find((m) => m.type === type);
  const style = mark('textStyle')?.attrs ?? {};
  const size = String(style['fontSize'] ?? '').match(/^([\d.]+)(pt|px)?$/);
  const family = String(style['fontFamily'] ?? '').toLowerCase();
  return {
    bold: !!mark('bold'),
    italic: !!mark('italic'),
    underline: !!mark('underline'),
    strike: !!mark('strike'),
    color: hexColor(style['color']),
    highlight: mark('highlight') ? (hexColor(mark('highlight')!.attrs?.['color']) ?? '#fff59d') : null,
    link: (mark('link')?.attrs?.['href'] as string | undefined) ?? null,
    size: size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : null,
    font: /courier|mono/.test(family) ? 'Courier'
      : /arial|helvetica/.test(family) ? 'Helvetica'
        : /times|georgia|garamond|cambria|(^|[^-])serif/.test(family.replace('sans-serif', '')) ? 'Times' : 'Roboto',
  };
}

/** CSS hex or rgb() (what pasted text brings) as "#rrggbb"; anything else is dropped. */
export function hexColor(value: unknown): string | null {
  const text = String(value ?? '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(text)) {
    return text;
  }
  if (/^#[0-9a-f]{3}$/.test(text)) {
    return '#' + [...text.slice(1)].map((c) => c + c).join('');
  }
  const rgb = text.match(/^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  return rgb ? '#' + rgb.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('') : null;
}

/** Colour of each kind of cue on paper: [line, background]. */
export const CUE_PRINT: Record<CueKind, [string, string]> = {
  SCENE: ['#6b3fa0', '#f3ecfa'],
  SONG: ['#0b57d0', '#e8effb'],
  MEDIA: ['#00796b', '#e5f2f0'],
  EFFECT: ['#b3261e', '#faeae9'],
  BACKGROUND: ['#a15c00', '#f8efe3'],
  SLIDE: ['#5f6368', '#f0f1f1'],
};

export function cueText(node: DocNode): { kind: CueKind; label: string; title: string; detail: string } {
  const cue = node.attrs as unknown as CueAttrs;
  return { kind: cue.kind, label: CUE_KINDS[cue.kind].label, title: cue.title, detail: cueDetail(cue) };
}

export function eventDate(startsAt: string | null): string {
  return startsAt ? new Date(startsAt).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' }) : '';
}
