import { describe, expect, it } from 'vitest';
import { EventDetail } from '../events/event';
import { LiveState } from '../live/live';
import { ScriptSegment, blockKeys, formatDuration, initialDocument, scriptTotals, segmentStates } from './script';

const segments: ScriptSegment[] = [
  { key: 'c1', type: 'SCENE', title: 'Um', itemId: 'i-c1' },
  { key: 'c1:n', type: 'NARRATION', title: 'Era', itemId: 'i-n1' },
  { key: 's1', type: 'SONG', title: 'Noite', itemId: 'i-s1' },
  { key: 'c2', type: 'SCENE', title: 'Dois', itemId: 'i-c2' },
  { key: 'b1:n', type: 'NARRATION', title: 'E então', itemId: 'i-n2' },
];

// "extra" was added by hand in the event, between the scenes.
function live(currentIndex: number, status: LiveState['status']): LiveState {
  const items = ['i-n1', 'i-s1', 'extra', 'i-n2'].map((id) => ({ id }));
  return { eventId: 'e', currentIndex, status, items } as unknown as LiveState;
}

describe('script', () => {
  it('gives each block the segment it belongs to', () => {
    const blocks = [
      { type: 'heading' },
      { type: 'cue', cueId: 'c1', cueKind: 'SCENE' as const },
      { type: 'paragraph' },
      { type: 'cue', cueId: 's1', cueKind: 'SONG' as const },
      { type: 'paragraph' },
      { type: 'cue', cueId: 'c2', cueKind: 'SCENE' as const },
      { type: 'cue', cueId: 'b1', cueKind: 'BACKGROUND' as const },
      { type: 'paragraph' },
    ];
    expect(blockKeys(blocks, segments)).toEqual([null, 'c1', 'c1:n', 's1', 's1', 'c2', 'b1:n', 'b1:n']);
  });

  it('follows the live event', () => {
    expect(segmentStates(segments, live(-1, 'REST'), 'e').size).toBe(0);
    expect(segmentStates(segments, live(1, 'PLAYING'), 'other').size).toBe(0);
    expect(Object.fromEntries(segmentStates(segments, live(0, 'SHOWING'), 'e')))
      .toEqual({ c1: 'scene', 'c1:n': 'current', s1: 'next' });
    expect(Object.fromEntries(segmentStates(segments, live(1, 'REST'), 'e')))
      .toEqual({ c1: 'done', 'c1:n': 'done', s1: 'done', 'b1:n': 'next' });
    expect(Object.fromEntries(segmentStates(segments, live(2, 'SHOWING'), 'e')))
      .toEqual({ c1: 'done', 'c1:n': 'done', s1: 'done', 'b1:n': 'next' });
    expect(Object.fromEntries(segmentStates(segments, live(3, 'SHOWING'), 'e')))
      .toEqual({ c1: 'done', 'c1:n': 'done', s1: 'done', c2: 'scene', 'b1:n': 'current' });
  });

  it('counts only what is read aloud', () => {
    const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
    const totals = scriptTotals({
      type: 'doc',
      content: [p('capa com elenco'), { type: 'cue', attrs: { kind: 'SCENE' } }, p('era uma vez'),
        { type: 'note', content: [p('apagar as luzes')] }, { type: 'cue', attrs: { kind: 'SONG', durationMs: 60000 } }],
    });
    expect(totals.words).toBe(3);
    expect(totals.mediaMs).toBe(60000);
  });

  it('starts from the items of the event, keeping their ids', () => {
    const event = { title: 'Cantata', items: [{ id: 'x', type: 'SONG', title: 'Noite', song: { id: 's', recordingId: null } }, { id: 'y', type: 'CLOCK', title: 'Relógio' }] };
    const doc = initialDocument(event as unknown as EventDetail);
    expect(doc.content!.map((n) => n.type)).toEqual(['heading', 'cue', 'paragraph']);
    expect(doc.content![1].attrs!['id']).toBe('x');
  });

  it('formats durations', () => {
    expect(formatDuration(204_000)).toBe('3:24');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
  });
});
