import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { catchError, combineLatest, debounceTime, of, switchMap, tap } from 'rxjs';
import { CurrentUser } from '../../../core/auth/current-user';
import { Job, isActive } from '../../../core/jobs/job';
import { JobsStream } from '../../../core/jobs/jobs-stream';
import { RECORDING_LABELS, SongPage } from '../../../core/songs/song';
import { SongsApi } from '../../../core/songs/songs-api';
import { ImportDialog, ImportDialogData } from '../../jobs/import-dialog';
import { MediaAsset } from '../../../core/media/media';
import { MediaUpload } from '../media-upload/media-upload';
import { MatSnackBar } from '@angular/material/snack-bar';

/** Songs that are in no album. */
@Component({
  selector: 'app-loose-songs-section',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule, MatProgressBarModule, MediaUpload, RouterLink],
  template: `
    @if (currentUser.canEditSongs()) {
      <app-media-upload purpose="SONG_AUDIO" accept="audio/*,video/*" hint="Arraste as músicas (áudio ou vídeo) para criar músicas avulsas" (uploaded)="onUploaded($event)" />
      <div class="actions">
        <button mat-stroked-button type="button" (click)="importLink()"><mat-icon>download</mat-icon> Importar do YouTube</button>
        @for (job of importing(); track job.id) {
          <span class="importing" role="status"><mat-icon>hourglass_top</mat-icon> {{ job.title }} · {{ job.status === 'QUEUED' ? 'na fila' : job.progress + '%' }}</span>
        }
      </div>
    }
    <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
      <mat-icon matPrefix>search</mat-icon>
      <mat-label>Buscar por título ou letra</mat-label>
      <input matInput [ngModel]="query()" (ngModelChange)="query.set($event); offset.set(0)" />
    </mat-form-field>
    @if (loading()) { <mat-progress-bar mode="indeterminate" /> }
    @if (page(); as p) {
      <ul class="list">
        @for (s of p.songs; track s.id) {
          <li>
            <a class="song" [routerLink]="['/musicas', s.id]">
              <mat-icon class="icon">music_note</mat-icon>
              <span class="main">
                <span class="title">{{ s.title }}</span>
                @if (s.firstLine && s.firstLine !== s.title) { <span class="meta">{{ s.firstLine }}</span> }
              </span>
              @for (r of s.recordings; track r) { <span class="badge">{{ labels[r] }}</span> }
            </a>
          </li>
        } @empty {
          <li class="empty">Nenhuma música avulsa. Músicas que não estão em nenhum álbum aparecem aqui.</li>
        }
      </ul>
      @if (p.total > pageSize) {
        <mat-paginator [length]="p.total" [pageSize]="pageSize" [pageIndex]="offset() / pageSize" [hidePageSize]="true"
                       (page)="onPage($event)" aria-label="Páginas de músicas avulsas" />
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1rem; }
    .search { width: 100%; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; }
    .importing { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.9rem; color: var(--mat-sys-on-surface-variant); }
    .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
    .song { display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 0.9rem; border-radius: var(--mat-sys-corner-medium);
      border: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface-container-low); color: inherit; text-decoration: none; }
    .song:hover { background: var(--mat-sys-surface-container); }
    .icon { color: var(--mat-sys-primary); }
    .main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .title { font-weight: 500; }
    .meta { font-size: 0.85rem; color: var(--mat-sys-on-surface-variant); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .badge { font-size: 0.75rem; padding: 0.1rem 0.5rem; border-radius: 999px; background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); }
    .empty { text-align: center; color: var(--mat-sys-on-surface-variant); padding: 1.5rem; }
  `,
})
export class LooseSongsSection {
  private readonly api = inject(SongsApi);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly jobs = inject(JobsStream);
  protected readonly currentUser = inject(CurrentUser);
  protected readonly labels = RECORDING_LABELS;
  /** Song imports (from a link) still running, and the ones this page followed to their end. */
  private readonly followed = new Set<string>();
  private readonly songImports = computed(() =>
    this.jobs.jobs().filter((j) => j.type === 'YOUTUBE_IMPORT' && j.params['target'] === 'SONG'));
  protected readonly importing = computed(() => this.songImports().filter(isActive));
  protected readonly pageSize = 50;

  protected readonly query = signal('');
  protected readonly offset = signal(0);
  /** Bumped to reload the list (a song was imported or uploaded). */
  private readonly refresh = signal(0);
  protected readonly loading = signal(true);
  protected readonly page = toSignal(
    combineLatest([toObservable(this.query).pipe(debounceTime(200)), toObservable(this.offset), toObservable(this.refresh)]).pipe(
      tap(() => this.loading.set(true)),
      switchMap(([q, offset]) => this.api.search(q, null, offset, this.pageSize, true).pipe(catchError(() => of(null)))),
      tap(() => this.loading.set(false)),
    ),
    { initialValue: null as SongPage | null },
  );

  constructor() {
    // When a song import finishes, the list shows the new song.
    effect(() => {
      let finished = false;
      for (const job of this.songImports()) {
        if (isActive(job)) {
          this.followed.add(job.id);
        } else if (this.followed.delete(job.id) && job.status === 'DONE') {
          finished = true;
        }
      }
      if (finished) {
        untracked(() => this.refresh.update((n) => n + 1));
      }
    });
  }

  /** An uploaded recording becomes a loose song (titled with the file's name). */
  protected onUploaded(asset: MediaAsset): void {
    this.api.fromRecording(asset.id, asset.title).subscribe({
      next: (song) => {
        this.snackBar.open(`Música criada: ${song.title}`, 'OK', { duration: 4000 });
        this.refresh.update((n) => n + 1);
      },
      error: () => this.snackBar.open('Não foi possível criar a música a partir do arquivo.', 'OK', { duration: 5000 }),
    });
  }

  protected onPage(event: PageEvent): void {
    this.offset.set(event.pageIndex * this.pageSize);
  }

  /** Imports a song from a link (YouTube or another site yt-dlp reads); it appears here when done. */
  protected importLink(): void {
    this.dialog
      .open<ImportDialog, ImportDialogData, Job>(ImportDialog, { data: { target: 'SONG' } })
      .afterClosed()
      .subscribe((job) => {
        if (job) {
          this.jobs.apply(job);
        }
      });
  }
}
