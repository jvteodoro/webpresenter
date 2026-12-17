import { TimerInfo } from './timer';
import { MediaKind } from '../media/media';
import { ItemType } from '../events/event';

export type LiveStatus = 'REST' | 'PLAYING' | 'PAUSED' | 'SHOWING';
export type PlaybackStatus = 'LOADING' | 'PLAYING' | 'PAUSED' | 'SHOWING' | 'ENDED' | 'REST' | 'FAILED';
export type LiveAction = 'PLAY' | 'SLIDE' | 'NEXT' | 'PREVIOUS' | 'PAUSE' | 'RESUME' | 'REST' | 'SEEK';

export interface LiveSlide {
  label: string;
  lines: string[];
  cue: string | null;
  instrumental: boolean;
}

export interface LiveItem {
  id: string;
  type: ItemType;
  title: string;
  kind: MediaKind | null;
  durationMs: number | null;
  /** Lyrics slides of a SONG item. */
  slides: LiveSlide[];
  hasAudio: boolean;
  timed: boolean;
  /** Name of the scene the item belongs to, or null. */
  scene: string | null;
  /** What a TIMER counts down to. */
  timer: TimerInfo | null;
}

export interface LivePlayer {
  id: string;
  name: string;
  online: boolean;
  ready: boolean;
  playback: PlaybackStatus | null;
  itemId: string | null;
  positionMs: number;
  durationMs: number;
  detail: string | null;
}

export interface LiveState {
  eventId: string | null;
  title: string | null;
  items: LiveItem[];
  currentIndex: number;
  /** Slide of the song on screen; -1 when the current item is not a song. */
  currentSlide: number;
  status: LiveStatus;
  itemStartedAt: string | null;
  players: LivePlayer[];
  version: number;
}

/**
 * Position of the media on screen: the most advanced player playing it, moved forward locally since
 * the state arrived. Null when nothing with a timeline is on.
 */
export function mediaProgress(
  state: LiveState | null,
  item: LiveItem | null,
  receivedAt: number,
  now: number,
): { position: number; duration: number; percent: number } | null {
  if (!state || !item || !isTimeBased(item)) {
    return null;
  }
  const reports = state.players.filter((p) => p.online && p.itemId === item.id && p.durationMs > 0);
  const best = reports.sort((a, b) => b.positionMs - a.positionMs)[0];
  const duration = best?.durationMs || item.durationMs || 0;
  if (!duration) {
    return null;
  }
  const elapsed = state.status === 'PLAYING' ? now - receivedAt : 0;
  const position = Math.min(duration, (best?.positionMs ?? 0) + Math.max(0, elapsed));
  return { position, duration, percent: (100 * position) / duration };
}

export function isTimeBased(item: LiveItem | null | undefined): boolean {
  return !!item && (item.kind === 'VIDEO' || item.kind === 'AUDIO' || item.hasAudio);
}
