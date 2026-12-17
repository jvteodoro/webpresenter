import { Editor, Extension, Extensions, Node, mergeAttributes } from '@tiptap/core';
import { Highlight } from '@tiptap/extension-highlight';
import { Image } from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { TextAlign } from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';
import { Placeholder } from '@tiptap/extensions';
import { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { StarterKit } from '@tiptap/starter-kit';
import { CUE_KINDS, CueAttrs, ScriptSegment, SegmentState, blockKeys, cueDetail, newId } from '../../core/scripts/script';

/** Cues live only at the top level, between blocks, so the order of the event is unambiguous. */
const ScriptDocumentNode = Node.create({ name: 'doc', topNode: true, content: '(block | cue)+' });

const CUE_ATTRS: (keyof CueAttrs)[] = [
  'id', 'kind', 'title', 'mediaId', 'mediaKind', 'songId', 'recordingId', 'recordingLabel', 'durationMs', 'background', 'body', 'starts', 'ends',
];

export interface CueOptions {
  /** Opens the cue's dialog. */
  onEdit: (cue: CueAttrs, pos: number) => void;
}

/** A marker of something the event presents: a scene, a song, a file, background music… */
const Cue = Node.create<CueOptions>({
  name: 'cue',
  group: 'cue',
  atom: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return { onEdit: () => undefined };
  },

  addAttributes() {
    return Object.fromEntries(CUE_ATTRS.map((name) => [name, { default: null, rendered: false }]));
  },

  // Copying keeps every attribute in one data attribute.
  parseHTML() {
    return [
      {
        tag: 'div[data-cue]',
        getAttrs: (element) => {
          try {
            const attrs = JSON.parse((element as HTMLElement).dataset['cue'] ?? '') as CueAttrs;
            return attrs && attrs.kind in CUE_KINDS ? { ...attrs } : false;
          } catch {
            return false;
          }
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const cue = node.attrs as CueAttrs;
    const detail = cueDetail(cue);
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-cue': JSON.stringify(cue), class: `cue cue-${cue.kind.toLowerCase()}` }),
      ['strong', {}, `${CUE_KINDS[cue.kind].label}: `],
      ['span', {}, cue.title + (detail ? ` (${detail})` : '')],
    ];
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      const cue = node.attrs as CueAttrs;
      const dom = document.createElement('div');
      dom.className = `cue cue-${cue.kind.toLowerCase()}`;
      dom.dataset['cueId'] = cue.id;
      dom.contentEditable = 'false';
      const element = (tag: string, className: string, text: string, parent: HTMLElement = dom) => {
        const e = document.createElement(tag);
        e.className = className;
        e.textContent = text;
        parent.append(e);
        return e;
      };
      element('span', 'cue-icon material-symbols-outlined', CUE_KINDS[cue.kind].icon).setAttribute('aria-hidden', 'true');
      const main = element('span', 'cue-main', '');
      element('span', 'cue-kind', CUE_KINDS[cue.kind].label, main);
      element('span', 'cue-title', cue.title, main);
      const detail = cueDetail(cue);
      if (detail) {
        element('span', 'cue-detail', detail, main);
      }
      if (editor.isEditable) {
        const button = (icon: string, label: string, run: (pos: number) => void) => {
          const b = element('button', 'cue-button material-symbols-outlined', icon) as HTMLButtonElement;
          b.type = 'button';
          b.title = label;
          b.setAttribute('aria-label', `${label}: ${cue.title}`);
          b.addEventListener('click', () => {
            const pos = getPos();
            if (pos !== undefined) {
              run(pos);
            }
          });
        };
        button('edit', 'Editar marcador', (pos) => this.options.onEdit(cue, pos));
        button('close', 'Remover marcador', (pos) =>
          editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize)));
      }
      return { dom, stopEvent: (event) => (event.target as HTMLElement).tagName === 'BUTTON' };
    };
  },

  addProseMirrorPlugins() {
    return [
      // A pasted copy of a cue is another cue: the later one gets a new id.
      new Plugin({
        key: new PluginKey('cueIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((t) => t.docChanged)) {
            return null;
          }
          const seen = new Set<string>();
          const tr = state.tr;
          state.doc.forEach((node, pos) => {
            if (node.type.name !== 'cue') {
              return;
            }
            if (!node.attrs['id'] || seen.has(node.attrs['id'])) {
              tr.setNodeAttribute(pos, 'id', newId());
            } else {
              seen.add(node.attrs['id']);
            }
          });
          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});

/** Directions for the team (lights, entrances): part of the document, not read aloud. */
const Note = Node.create({
  name: 'note',
  group: 'block',
  content: 'block+',
  defining: true,
  parseHTML: () => [{ tag: 'aside[data-note]' }],
  renderHTML: ({ HTMLAttributes }) => ['aside', mergeAttributes(HTMLAttributes, { 'data-note': '', class: 'note' }), 0],
});

const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: 'div[data-page-break]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-page-break': '', class: 'page-break' })],
});

/** Pictures are kept inside the document; links to other sites would not export or work offline. */
const EmbeddedImage = Image.extend({
  parseHTML: () => [{ tag: 'img[src^="data:image/"]' }],
}).configure({ allowBase64: true });

/** Line spacing of whole paragraphs. */
const LineSpacing = Extension.create({
  name: 'lineSpacing',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => (/^[\d.]+$/.test(element.style.lineHeight) ? element.style.lineHeight : null),
            renderHTML: ({ lineHeight }) => (lineHeight ? { style: `line-height: ${lineHeight}` } : {}),
          },
        },
      },
    ];
  },
});

interface Progress {
  segments: ScriptSegment[];
  states: Map<string, SegmentState>;
}

const progressKey = new PluginKey<Progress>('progress');

/** Marks the blocks already presented, the current ones and the next, following the live event. */
const LiveProgress = Extension.create({
  name: 'liveProgress',
  addProseMirrorPlugins() {
    return [
      new Plugin<Progress>({
        key: progressKey,
        state: {
          init: () => ({ segments: [], states: new Map() }),
          apply: (tr, value) => (tr.getMeta(progressKey) as Progress | undefined) ?? value,
        },
        props: {
          decorations(state) {
            const progress = progressKey.getState(state);
            if (!progress?.states.size) {
              return null;
            }
            const nodes: { node: PmNode; pos: number }[] = [];
            state.doc.forEach((node, pos) => nodes.push({ node, pos }));
            const keys = blockKeys(
              nodes.map(({ node }) => ({ type: node.type.name, cueId: node.attrs['id'], cueKind: node.attrs['kind'] })),
              progress.segments,
            );
            return DecorationSet.create(state.doc, nodes.flatMap(({ node, pos }, i) => {
              const status = keys[i] && progress.states.get(keys[i]);
              return status ? [Decoration.node(pos, pos + node.nodeSize, { class: `seg-${status}` })] : [];
            }));
          },
        },
      }),
    ];
  },
});

export function showProgress(editor: Editor, progress: Progress): void {
  editor.view.dispatch(editor.state.tr.setMeta(progressKey, progress).setMeta('addToHistory', false));
}

export function scriptExtensions(options: CueOptions): Extensions {
  return [
    ScriptDocumentNode,
    StarterKit.configure({ document: false, link: { openOnClick: false, defaultProtocol: 'https' }, codeBlock: false, code: false }),
    TextStyleKit.configure({ backgroundColor: false, lineHeight: false }),
    LineSpacing,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Highlight.configure({ multicolor: true }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: true } }),
    EmbeddedImage,
    Placeholder.configure({ placeholder: 'Escreva a narração ou insira uma cena, música ou mídia…' }),
    Cue.configure(options),
    Note,
    PageBreak,
    LiveProgress,
  ];
}

/**
 * Inserts cues where the cursor is. In the middle of a paragraph the text is split there, so a sound
 * can come exactly between two words; inside a list or table they go after it.
 */
export function insertCues(editor: Editor, cues: CueAttrs[]): void {
  const { state } = editor;
  const { $to } = state.selection;
  const tr = state.tr;
  const nodes = cues.map((attrs) => state.schema.nodes['cue'].create(attrs));
  let from: number;
  let to: number;
  if ($to.depth === 0) {
    from = to = state.selection.to;
  } else if ($to.depth > 1 || $to.parentOffset === $to.parent.content.size) {
    to = $to.after(1);
    // An empty paragraph gives its place to the cue.
    from = $to.depth === 1 && $to.parent.type.name === 'paragraph' && $to.parent.content.size === 0 ? $to.before(1) : to;
  } else if ($to.parentOffset === 0) {
    from = to = $to.before(1);
  } else {
    tr.split($to.pos);
    from = to = $to.pos + 1;
  }
  tr.replaceWith(from, to, nodes);
  const after = from + nodes.reduce((size, n) => size + n.nodeSize, 0);
  if (!tr.doc.resolve(after).nodeAfter?.isTextblock) {
    tr.insert(after, state.schema.nodes['paragraph'].create());
  }
  tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
  editor.view.dispatch(tr);
  editor.view.focus();
}

/** Replaces the attributes of the cue with this id (it may have moved while its dialog was open). */
export function updateCue(editor: Editor, cue: CueAttrs): void {
  editor.state.doc.forEach((node, pos) => {
    if (node.type.name === 'cue' && node.attrs['id'] === cue.id) {
      editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, cue));
    }
  });
}
