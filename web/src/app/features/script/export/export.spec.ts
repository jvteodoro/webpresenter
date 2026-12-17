import { DocNode } from '../../../core/scripts/script';
import { formatOf, hexColor } from './formatting';
import { definition } from './pdf';
import { htmlPage, markdown, plainText } from './text';

const p = (text: string, ...marks: { type: string; attrs?: Record<string, unknown> }[]): DocNode =>
  ({ type: 'paragraph', content: [{ type: 'text', text, marks }] });
const doc: DocNode = {
  type: 'doc',
  content: [
    { type: 'cue', attrs: { id: 'a', kind: 'SCENE', title: 'Os pastores' } },
    p('Não temas! ', { type: 'bold' }),
    { type: 'orderedList', attrs: { start: 2 }, content: [{ type: 'listItem', content: [p('dois')] }, { type: 'listItem', content: [p('três')] }] },
    { type: 'pageBreak' },
    { type: 'note', content: [p('Luz azul')] },
    { type: 'pageBreak' },
  ],
};

describe('script export', () => {
  it('writes Markdown and plain text with cues, lists and notes', () => {
    expect(markdown(doc)).toBe('## Cena: Os pastores\n\n**Não temas!** \n\n2. dois\n3. três\n\n> **Nota para a equipe:** Luz azul\n');
    expect(plainText(doc)).toContain('=== CENA: Os pastores ===\n\nNão temas!');
  });

  it('escapes the title of the web page', () => {
    expect(htmlPage({ title: '<script>', startsAt: null, doc, html: '<p>x</p>' })).toContain('<title>&lt;script&gt;</title>');
  });

  it('puts a page break on what comes next, and none at the end of the document', () => {
    const content = definition({ title: 't', startsAt: null, doc, html: '' })['content'] as Record<string, unknown>[];
    expect(content.map((c) => c['pageBreak'] ?? null)).toEqual([null, null, null, 'before']);
  });

  it('reads fonts, sizes and colours, also from pasted text', () => {
    const style = (attrs: Record<string, unknown>) => formatOf({ type: 'text', marks: [{ type: 'textStyle', attrs }] });
    expect(style({ fontFamily: 'Arial, Helvetica, sans-serif' }).font).toBe('Helvetica');
    expect(style({ fontFamily: '"Times New Roman", Times, serif' }).font).toBe('Times');
    expect(style({ fontFamily: 'Verdana, sans-serif' }).font).toBe('Roboto');
    expect(style({ fontSize: '16px' }).size).toBe(12);
    expect(hexColor('rgb(255, 0, 10)')).toBe('#ff000a');
    expect(hexColor('#abc')).toBe('#aabbcc');
    expect(hexColor('red; x')).toBeNull();
  });
});
