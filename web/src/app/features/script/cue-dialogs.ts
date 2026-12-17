import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, filter, map, switchMap } from 'rxjs';
import { SceneInput, SlideInput } from '../../core/events/event';
import { MediaKind, MediaPurpose } from '../../core/media/media';
import { MediaApi } from '../../core/media/media-api';
import { CueAttrs, CueKind, newId } from '../../core/scripts/script';
import { RECORDING_LABELS } from '../../core/songs/song';
import { BackgroundChoice, BackgroundPickerData, BackgroundPickerDialog } from '../audio/background-picker-dialog';
import { MediaPickerData, MediaPickerDialog } from '../events/dialogs/media-picker-dialog';
import { SceneDialog } from '../events/dialogs/scene-dialog';
import { SlideDialog } from '../events/dialogs/slide-dialog';
import { SongChoice, SongPickerData, SongPickerDialog } from '../events/dialogs/song-picker-dialog';

/** Opens the dialog of each kind of cue; gives the cues chosen (nothing when cancelled). */
@Injectable({ providedIn: 'root' })
export class CueDialogs {
  private readonly dialog = inject(MatDialog);
  private readonly media = inject(MediaApi);

  /**
   * @param current the cue being changed, or null for new ones. A changed cue keeps its id (the
   *     first of several files replaces it; the others are new cues).
   */
  open(kind: CueKind, current: CueAttrs | null = null): Observable<CueAttrs[]> {
    return this.choose(kind, current).pipe(
      map((cues) => cues.map((cue, i) => ({ ...cue, kind, id: i === 0 && current ? current.id : newId() }))),
    );
  }

  private choose(kind: CueKind, current: CueAttrs | null): Observable<Omit<CueAttrs, 'id' | 'kind'>[]> {
    switch (kind) {
      case 'SCENE':
        return this.dialog
          .open<SceneDialog, SceneInput | null, SceneInput>(SceneDialog, {
            data: current && { title: current.title, starts: current.starts ?? null, ends: current.ends ?? null },
          })
          .afterClosed()
          .pipe(filter((s): s is SceneInput => !!s), map((s) => [s]));
      case 'SONG':
        return this.dialog
          .open<SongPickerDialog, SongPickerData, SongChoice>(SongPickerDialog, { data: { mode: 'event' }, maxWidth: '95vw' })
          .afterClosed()
          .pipe(
            filter((c): c is SongChoice => !!c),
            map(({ songId, recordingId, song }) => {
              const recording = song?.recordings.find((r) => r.id === recordingId);
              return [{
                title: song?.title ?? 'Música', songId, recordingId,
                recordingLabel: recording ? RECORDING_LABELS[recording.kind] : null,
                durationMs: recording?.media.durationMs ?? null,
              }];
            }),
          );
      case 'MEDIA':
        return this.pickMedia('Inserir mídia', ['GENERAL', 'MISC', 'MUSICAL_MESSAGE']);
      case 'EFFECT':
        return this.pickMedia('Inserir efeito sonoro', ['SOUND_EFFECT'], ['AUDIO']);
      case 'BACKGROUND':
        return this.dialog
          .open<BackgroundPickerDialog, BackgroundPickerData, BackgroundChoice>(BackgroundPickerDialog, {
            data: { title: 'Fundo musical a partir daqui', current: current?.background ?? null, inheritLabel: 'Voltar ao fundo do evento' },
          })
          .afterClosed()
          .pipe(filter((c): c is BackgroundChoice => !!c), map((c) => [{ title: c.name, background: c.source }]));
      case 'SLIDE':
        return this.dialog
          .open<SlideDialog, SlideInput | null, SlideInput>(SlideDialog, {
            data: current && { slideTitle: current.title, slideBody: current.body ?? '' },
          })
          .afterClosed()
          .pipe(filter((s): s is SlideInput => !!s), map((s) => [{ title: s.slideTitle, body: s.slideBody }]));
    }
  }

  private pickMedia(title: string, purposes: MediaPurpose[], kinds?: MediaKind[]): Observable<Omit<CueAttrs, 'id' | 'kind'>[]> {
    return this.dialog
      .open<MediaPickerDialog, MediaPickerData, string[]>(MediaPickerDialog, { data: { title, purposes, kinds } })
      .afterClosed()
      .pipe(
        filter((ids): ids is string[] => !!ids?.length),
        switchMap((ids) => this.media.list(purposes).pipe(
          map((all) => ids.map((id) => all.find((m) => m.id === id)).filter((m) => !!m)),
          map((files) => files.map((m) => ({ title: m.title, mediaId: m.id, mediaKind: m.kind, durationMs: m.durationMs }))),
        )),
      );
  }
}
