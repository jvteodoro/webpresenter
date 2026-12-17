import { DocNode } from '../../../core/scripts/script';
import { cueText, eventDate } from './formatting';
import type { ScriptExport } from './export';

/** The script as plain text, with the cues between brackets. */
export function plainText(doc: DocNode): string {
  return render(doc, false);
}

export function markdown(doc: DocNode): string {
  return render(doc, true);
}

function render(doc: DocNode, md: boolean): string {
  return (doc.content ?? []).map((n) => block(n, md)).filter((t) => t !== null).join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

function block(node: DocNode, md: boolean): string | null {
  const children = () => (node.content ?? []).map((n) => block(n, md)).filter((t) => t !== null);
  switch (node.type) {
    case 'paragraph':
      return inline(node, md);
    case 'heading':
      return md ? `${'#'.repeat(Number(node.attrs?.['level'] ?? 1))} ${inline(node, md)}` : inline(node, md).toUpperCase();
    case 'bulletList':
    case 'orderedList':
    case 'taskList': {
      const start = Number(node.attrs?.['start'] ?? 1);
      return (node.content ?? []).map((item, i) => {
        const bullet = node.type === 'orderedList' ? `${start + i}. `
          : node.type === 'taskList' ? `- [${item.attrs?.['checked'] ? 'x' : ' '}] ` : '- ';
        const text = (item.content ?? []).map((n) => block(n, md)).filter((t) => t !== null).join('\n');
        return bullet + text.replace(/\n/g, '\n' + ' '.repeat(bullet.length));
      }).join('\n');
    }
    case 'blockquote':
      return children().join('\n\n').replace(/^/gm, '> ');
    case 'note':
      return md ? `> **Nota para a equipe:** ${children().join('\n\n').replace(/\n/g, '\n> ')}` : `(Nota para a equipe: ${children().join(' ')})`;
    case 'horizontalRule':
      return md ? '---' : '----------';
    case 'table': {
      const rows = (node.content ?? []).map((row) =>
        (row.content ?? []).map((cell) => (cell.content ?? []).map((n) => block(n, md) ?? '').join(' ').replace(/\n/g, ' ').replace(/\|/g, md ? '\\|' : '|')));
      return rows.map((r, i) => md ? `| ${r.join(' | ')} |${i === 0 ? `\n|${r.map(() => ' --- |').join('')}` : ''}` : r.join('\t')).join('\n');
    }
    case 'cue': {
      const cue = cueText(node);
      const detail = cue.detail ? ` (${cue.detail})` : '';
      if (cue.kind === 'SCENE') {
        return md ? `## ${cue.label}: ${cue.title}${detail}` : `=== ${cue.label.toUpperCase()}: ${cue.title}${detail} ===`;
      }
      return md ? `**[${cue.label}: ${cue.title}${detail}]**` : `[${cue.label.toUpperCase()}: ${cue.title}${detail}]`;
    }
    default:
      return null; // pictures and page breaks have no text
  }
}

function inline(node: DocNode, md: boolean): string {
  return (node.content ?? []).map((n) => {
    if (n.type === 'hardBreak') {
      return md ? '  \n' : '\n';
    }
    const text = n.text ?? '';
    if (!md) {
      return text;
    }
    const has = (type: string) => n.marks?.some((m) => m.type === type);
    // Marks must touch the words, not the spaces around them.
    const [, before, words, after] = text.replace(/([\\*_`[\]])/g, '\\$1').match(/^(\s*)([\s\S]*?)(\s*)$/)!;
    if (!words) {
      return text;
    }
    let out = words;
    if (has('strike')) out = `~~${out}~~`;
    if (has('italic')) out = `*${out}*`;
    if (has('bold')) out = `**${out}**`;
    const href = n.marks?.find((m) => m.type === 'link')?.attrs?.['href'];
    return before + (href ? `[${out}](${href})` : out) + after;
  }).join('');
}

/** A page that stands alone, readable anywhere and printable. */
export function htmlPage(script: ScriptExport): string {
  const title = escapeHtml(script.title);
  const date = eventDate(script.startsAt);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body { max-width: 46rem; margin: 2rem auto; padding: 0 1rem; font: 12pt/1.5 Roboto, Arial, sans-serif; color: #1f1f1f; }
table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #ccc; padding: .3em .5em; text-align: left; vertical-align: top; }
img { max-width: 100%; } blockquote { margin-left: 0; padding-left: 1em; border-left: 3px solid #ccc; }
.cue { margin: .8em 0; padding: .5em .8em; border-left: 4px solid #0b57d0; background: #e8effb; break-inside: avoid; }
.cue-scene { font-size: 1.3em; border-color: #6b3fa0; background: #f3ecfa; } .cue-media { border-color: #00796b; background: #e5f2f0; }
.cue-effect { border-color: #b3261e; background: #faeae9; } .cue-background { border-color: #a15c00; background: #f8efe3; }
.cue-slide { border-color: #5f6368; background: #f0f1f1; } .note { padding: .5em .8em; background: #fbf3dc; font-size: .9em; }
.page-break { break-after: page; } ul[data-type=taskList] { list-style: none; padding-left: 0; } ul[data-type=taskList] li { display: flex; gap: .5em; }
p:empty::after { content: "\\00a0"; }
</style>
</head>
<body>
${date ? `<p><small>${escapeHtml(date)}</small></p>\n` : ''}${script.html.replace(/ data-cue="[^"]*"/g, '')}
</body>
</html>
`;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
