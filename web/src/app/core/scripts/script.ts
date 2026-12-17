import { BackgroundSource } from '../audio/background';
import { EventDetail, EventItem, ItemType } from '../events/event';
import { LiveState } from '../live/live';
import { MediaKind } from '../media/media';

/** A node of the script document (ProseMirror JSON). */
export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}

/** What a cue inserts in the event. BACKGROUND: background music from there on. */
export type CueKind = 'SCENE' | 'SONG' | 'MEDIA' | 'EFFECT' | 'BACKGROUND' | 'SLIDE';

/** Attributes of a `cue` node; the server reads id, kind, title and the fields of its kind. */
export interface CueAttrs {
  id: string;
  kind: CueKind;
  title: string;
  mediaId?: string | null;
  mediaKind?: MediaKind | null;
  songId?: string | null;
  recordingId?: string | null;
  /** "Cantado", "Playback"… (for display). */
  recordingLabel?: string | null;
  durationMs?: number | null;
  background?: BackgroundSource | null;
  body?: string | null;
  /** "HH:mm" planned times of a scene. */
  starts?: string | null;
  ends?: string | null;
}

/** What the document presents, in order, as the server made it. */
export interface ScriptSegment {
  /** The cue's id, or `<id of the cue before>:n` for a narration. */
  key: string;
  type: ItemType;
  title: string;
  /** The event's item; null when its song or file is no longer in the library. */
  itemId: string | null;
}

export interface Script {
  eventId: string;
  title: string;
  startsAt: string | null;
  current: boolean;
  /** Null when the event has no script yet. */
  content: DocNode | null;
  version: number | null;
  updatedAt: string | null;
  updatedBy: string | null;
  segments: ScriptSegment[];
}

export const CUE_KINDS: Record<CueKind, { label: string; icon: string }> = {
  SCENE: { label: 'Cena', icon: 'theaters' },
  SONG: { label: 'Música', icon: 'queue_music' },
  MEDIA: { label: 'Mídia', icon: 'perm_media' },
  EFFECT: { label: 'Efeito sonoro', icon: 'notifications_active' },
  BACKGROUND: { label: 'Fundo musical', icon: 'graphic_eq' },
  SLIDE: { label: 'Slide de texto', icon: 'text_fields' },
};

export const SEGMENT_ICONS: Partial<Record<ItemType, string>> = {
  SCENE: 'theaters',
  SONG: 'queue_music',
  MEDIA: 'perm_media',
  SLIDE: 'text_fields',
  NARRATION: 'record_voice_over',
};

/** "Vídeo", "Cantado · 3:24", "19:00–19:20": what complements a cue's title. */
export function cueDetail(cue: CueAttrs): string {
  const parts: (string | null | undefined)[] = [];
  if (cue.kind === 'SCENE') {
    const [s, e] = [cue.starts?.slice(0, 5), cue.ends?.slice(0, 5)];
    parts.push(s && e ? `${s}–${e}` : s ? `a partir de ${s}` : e ? `até ${e}` : null);
  }
  if (cue.kind === 'SONG') {
    parts.push(cue.recordingId ? cue.recordingLabel : 'sem áudio');
  }
  if (cue.kind === 'MEDIA') {
    parts.push(cue.mediaKind ? { VIDEO: 'vídeo', AUDIO: 'áudio', IMAGE: 'imagem' }[cue.mediaKind] : null);
  }
  if (cue.kind === 'SLIDE') {
    parts.push(cue.body?.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join(' · '));
  }
  if (cue.durationMs) {
    parts.push(formatDuration(cue.durationMs));
  }
  return parts.filter(Boolean).join(' · ');
}

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const mmss = `${h ? String(m).padStart(2, '0') : m}:${String(s).padStart(2, '0')}`;
  return h ? `${h}:${mmss}` : mmss;
}

/** A random UUID; works without HTTPS too (crypto.randomUUID does not). */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The segment a top-level block belongs to; mirrors the server's ScriptPlan. */
export interface Block {
  type: string;
  cueId?: string | null;
  cueKind?: CueKind | null;
}

/**
 * Segment key of each top-level block, among the segments the script has. Blocks that present
 * nothing (a heading right after a song) follow the cue before them; those of the cover have none.
 */
export function blockKeys(blocks: Block[], segments: ScriptSegment[]): (string | null)[] {
  const known = new Set(segments.map((s) => s.key));
  let cue: string | null = null;
  return blocks.map((b) => {
    if (b.type === 'cue' && b.cueId) {
      cue = b.cueId;
      const opens = b.cueKind === 'BACKGROUND' ? `${cue}:n` : cue;
      return known.has(opens) ? opens : null;
    }
    const narration = `${cue ?? 'start'}:n`;
    return known.has(narration) ? narration : cue && known.has(cue) ? cue : null;
  });
}

/** done: already presented; current: on now; scene: the scene we are in; next: what "Próximo" starts. */
export type SegmentState = 'done' | 'current' | 'scene' | 'next';

/** Where the live presentation is in the script (empty when it presents another event). */
export function segmentStates(segments: ScriptSegment[], live: LiveState | null, eventId: string): Map<string, SegmentState> {
  const states = new Map<string, SegmentState>();
  if (!live || live.eventId !== eventId || live.currentIndex < 0) {
    return states;
  }
  const indexOf = new Map(live.items.map((item, i) => [item.id, i]));
  const at = live.currentIndex;
  const resting = live.status === 'REST';
  const indexes = segments.map((s) => (s.itemId && s.type !== 'SCENE' ? (indexOf.get(s.itemId) ?? null) : null));
  // Items added by hand in the event are not in the script: "next" is the first script item ahead.
  const next = indexes.find((i) => i !== null && i > at) ?? null;
  segments.forEach((s, n) => {
    if (s.type === 'SCENE') {
      let end = segments.findIndex((x, m) => m > n && x.type === 'SCENE');
      end = end < 0 ? segments.length : end;
      const inside = indexes.slice(n + 1, end).filter((i): i is number => i !== null);
      if (inside.length) {
        const [first, last] = [inside[0], inside[inside.length - 1]];
        const over = at > last || (at === last && resting);
        if (over) {
          states.set(s.key, 'done');
        } else if (at >= first) {
          states.set(s.key, 'scene');
        }
      }
      return;
    }
    const i = indexes[n];
    if (i === null) {
      return;
    }
    if (i < at || (i === at && resting)) {
      states.set(s.key, 'done');
    } else if (i === at) {
      states.set(s.key, 'current');
    } else if (i === next) {
      states.set(s.key, 'next');
    }
  });
  return states;
}

/** Words per minute of a calm reading aloud. */
const WORDS_PER_MINUTE = 130;

/** Words narrated and the estimated times, for planning the length of the event. */
export function scriptTotals(doc: DocNode): { words: number; narrationMs: number; mediaMs: number } {
  const blocks = doc.content ?? [];
  let cover = blocks.some((b) => b.type === 'cue' && b.attrs?.['kind'] === 'SCENE');
  let words = 0;
  let mediaMs = 0;
  for (const block of blocks) {
    if (block.type === 'cue') {
      cover &&= block.attrs?.['kind'] !== 'SCENE';
      mediaMs += Number(block.attrs?.['durationMs'] ?? 0);
    } else if (!cover && block.type !== 'heading' && block.type !== 'note') {
      words += nodeText(block).split(/\s+/).filter(Boolean).length;
    }
  }
  return { words, narrationMs: (words / WORDS_PER_MINUTE) * 60_000, mediaMs };
}

/** Plain text of a node; blocks and line breaks separated by spaces. */
export function nodeText(node: DocNode): string {
  if (node.type === 'text') {
    return node.text ?? '';
  }
  if (node.type === 'hardBreak') {
    return ' ';
  }
  return (node.content ?? []).map((c) => nodeText(c) + (c.type === 'text' ? '' : ' ')).join('');
}

/**
 * First document of an event: its title, and a cue for each item it already has. The cues keep the
 * items' ids, so saving takes over those items instead of duplicating them.
 */
export function initialDocument(event: EventDetail): DocNode {
  const cues = event.items.map(cueOfItem).filter((c): c is CueAttrs => !!c);
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: event.title }] },
      ...cues.flatMap((attrs): DocNode[] => [{ type: 'cue', attrs: { ...attrs } }, { type: 'paragraph' }]),
      ...(cues.length ? [] : [{ type: 'paragraph' }]),
    ],
  };
}

const RECORDING_NAMES: Record<string, string> = { SUNG: 'Cantado', PLAYBACK: 'Playback', OTHER: 'Outra gravação' };

/** Clocks, timers and slots have no cue: they stay in the event as they are. */
function cueOfItem(item: EventItem): CueAttrs | null {
  switch (item.type) {
    case 'SCENE':
      return { id: item.id, kind: 'SCENE', title: item.title, starts: item.scene?.starts?.slice(0, 5), ends: item.scene?.ends?.slice(0, 5) };
    case 'SONG':
      return {
        id: item.id, kind: 'SONG', title: item.title, songId: item.song?.id, recordingId: item.song?.recordingId,
        recordingLabel: item.song?.recordingKind ? RECORDING_NAMES[item.song.recordingKind] : null, durationMs: item.song?.durationMs,
      };
    case 'MEDIA':
      return { id: item.id, kind: 'MEDIA', title: item.title, mediaId: item.media?.id, mediaKind: item.media?.kind, durationMs: item.media?.durationMs };
    case 'SLIDE':
      return { id: item.id, kind: 'SLIDE', title: item.title, body: item.slide?.body };
    default:
      return null;
  }
}
