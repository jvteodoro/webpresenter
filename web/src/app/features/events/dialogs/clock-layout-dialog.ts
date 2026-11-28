import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSliderModule } from '@angular/material/slider';
import { MatSnackBar } from '@angular/material/snack-bar';
import { filter } from 'rxjs';
import { ClockLayout, ClockLayoutsApi } from '../../../core/clocks/clock-layouts';
import { MediaApi } from '../../../core/media/media-api';
import { MediaPickerData, MediaPickerDialog } from './media-picker-dialog';

export interface ClockLayoutDialogData {
  title: string;
  /** The item's background image; null: choose one. */
  backgroundMediaId: string | null;
  backgroundUrl: string | null;
}

/** Closes with the background image the layout belongs to (the item's background becomes it). */
export interface ClockLayoutResult {
  backgroundMediaId: string;
}

const SAMPLE_TIME = '12:34:56';
const SAMPLE_DATE = 'Sábado, 28 de novembro';

/**
 * Where the clock sits on its background: the image is shown with its own proportions, and the clock
 * is dragged to place it. The place and look are saved per image, so every event that shows the image
 * shows the clock there.
 */
@Component({
  selector: 'app-clock-layout-dialog',
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatDialogModule, MatIconModule, MatSliderModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content class="content">
      @if (backgroundId()) {
        <div class="stage" #stage [style.aspect-ratio]="ratio()">
          @if (url(); as src) {
            <img class="background" [src]="src" alt="" (load)="onImageLoad($event)" />
          }
          <div class="clock" #box role="group" aria-label="Relógio: arraste para posicionar"
               [style.left.%]="layout().x * 100" [style.top.%]="layout().y * 100" [style.width.%]="layout().width * 100"
               [style.font-size]="(layout().size * 100) + 'cqh'" [style.color]="layout().color"
               (pointerdown)="onPointerDown($event, box)" (pointermove)="onPointerMove($event, box, stage)"
               (pointerup)="grab = null" (pointercancel)="grab = null">
            <span class="digits">{{ sampleTime }}</span>
            @if (layout().showDate) { <span class="date" [style.font-size]="(layout().size * 30) + 'cqh'">{{ sampleDate }}</span> }
          </div>
        </div>
        <div class="controls">
          <label>Largura
            <mat-slider min="30" max="100" step="1" discrete><input matSliderThumb [ngModel]="layout().width * 100" (ngModelChange)="set('width', $event / 100)" aria-label="Largura" /></mat-slider>
          </label>
          <label>Tamanho dos números
            <mat-slider min="5" max="50" step="1" discrete><input matSliderThumb [ngModel]="layout().size * 100" (ngModelChange)="set('size', $event / 100)" aria-label="Tamanho dos números" /></mat-slider>
          </label>
          <label class="colour">Cor do texto
            <input type="color" [ngModel]="layout().color" (ngModelChange)="set('color', $event)" aria-label="Cor do texto" />
          </label>
          <mat-checkbox [ngModel]="layout().showDate" (ngModelChange)="set('showDate', $event)">Mostrar a data</mat-checkbox>
        </div>
        <div class="image-row">
          <button mat-button type="button" (click)="chooseImage()"><mat-icon>image</mat-icon> Trocar a imagem</button>
        </div>
      } @else {
        <p class="hint">Escolha a imagem de fundo do relógio. A posição é guardada para essa imagem.</p>
        <button mat-flat-button type="button" (click)="chooseImage()"><mat-icon>image</mat-icon> Escolher imagem</button>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancelar</button>
      <button mat-flat-button type="button" [disabled]="!backgroundId() || saving()" (click)="save()">Salvar posição</button>
    </mat-dialog-actions>
  `,
  styles: `
    .content { display: flex; flex-direction: column; gap: 0.75rem; min-width: min(46rem, 92vw); }
    .stage { position: relative; width: 100%; container-type: size; overflow: hidden; background: #000;
      border-radius: 8px; }
    .background { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; user-select: none; }
    .clock { position: absolute; display: flex; flex-direction: column; align-items: center; gap: 0.2em;
      cursor: grab; touch-action: none; padding: 0.15em 0.25em; border: 1px dashed rgba(255,255,255,0.6);
      border-radius: 6px; text-shadow: 0 2px 8px rgba(0,0,0,0.8); font-family: Monospaced, monospace;
      font-variant-numeric: tabular-nums; user-select: none; box-sizing: border-box; }
    .clock:active { cursor: grabbing; }
    .digits { font-weight: 700; line-height: 1; }
    .date { line-height: 1.1; opacity: 0.85; font-family: Roboto, sans-serif; }
    .controls { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem 1rem; align-items: center; }
    .controls label { display: flex; flex-direction: column; font: var(--mat-sys-label-large); }
    .controls .colour { flex-direction: row; align-items: center; gap: 0.5rem; }
    .hint { margin: 0; color: var(--mat-sys-on-surface-variant); }
  `,
})
export class ClockLayoutDialog {
  protected readonly data = inject<ClockLayoutDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ClockLayoutDialog, ClockLayoutResult>);
  private readonly api = inject(ClockLayoutsApi);
  private readonly mediaApi = inject(MediaApi);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly backgroundId = signal<string | null>(this.data.backgroundMediaId);
  protected readonly url = signal<string | null>(this.data.backgroundUrl);
  protected readonly ratio = signal<number>(16 / 9);
  protected readonly layout = signal<ClockLayout>({ x: 0.1, y: 0.4, width: 0.8, size: 0.2, color: '#ffffff', showDate: true, saved: false });
  protected readonly saving = signal(false);
  protected readonly sampleTime = SAMPLE_TIME;
  protected readonly sampleDate = SAMPLE_DATE;
  /** Pointer offset inside the clock while dragging (null: not dragging). */
  protected grab: { dx: number; dy: number } | null = null;

  constructor() {
    const id = this.data.backgroundMediaId;
    if (id) {
      this.loadLayout(id);
      if (!this.data.backgroundUrl) {
        this.mediaApi.downloadUrl(id).subscribe({ next: (u) => this.url.set(u.url), error: () => undefined });
      }
    }
  }

  protected set<K extends keyof ClockLayout>(key: K, value: ClockLayout[K]): void {
    this.layout.update((l) => ({ ...l, [key]: value }));
  }

  protected onImageLoad(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img.naturalWidth && img.naturalHeight) {
      this.ratio.set(img.naturalWidth / img.naturalHeight);
    }
  }

  protected onPointerDown(event: PointerEvent, box: HTMLElement): void {
    const b = box.getBoundingClientRect();
    this.grab = { dx: event.clientX - b.left, dy: event.clientY - b.top };
    box.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  /** Drags the clock, kept inside the image. */
  protected onPointerMove(event: PointerEvent, box: HTMLElement, stage: HTMLElement): void {
    if (!this.grab) {
      return;
    }
    const s = stage.getBoundingClientRect();
    const boxHeight = box.getBoundingClientRect().height / s.height;
    const l = this.layout();
    const x = clamp((event.clientX - this.grab.dx - s.left) / s.width, 0, 1 - l.width);
    const y = clamp((event.clientY - this.grab.dy - s.top) / s.height, 0, 1 - boxHeight);
    this.layout.update((cur) => ({ ...cur, x, y }));
  }

  protected chooseImage(): void {
    const data: MediaPickerData = { title: 'Imagem de fundo do relógio', purposes: ['GENERAL', 'MISC', 'MUSICAL_MESSAGE'], kinds: ['IMAGE'] };
    this.dialog
      .open<MediaPickerDialog, MediaPickerData, string[]>(MediaPickerDialog, { data })
      .afterClosed()
      .pipe(filter((ids): ids is string[] => !!ids && ids.length > 0))
      .subscribe(([id]) => {
        this.backgroundId.set(id);
        this.url.set(null);
        this.loadLayout(id);
        this.mediaApi.downloadUrl(id).subscribe({ next: (u) => this.url.set(u.url), error: () => undefined });
      });
  }

  protected save(): void {
    const id = this.backgroundId();
    if (!id) {
      return;
    }
    this.saving.set(true);
    this.api.save(id, { ...this.layout(), saved: true }).subscribe({
      next: () => this.ref.close({ backgroundMediaId: id }),
      error: (e: HttpErrorResponse) => {
        this.saving.set(false);
        this.snackBar.open(e.error?.detail ?? `Não foi possível salvar (${e.status}).`, 'OK', { duration: 5000 });
      },
    });
  }

  private loadLayout(id: string): void {
    this.api.get(id).subscribe({
      next: (l) => this.layout.set(l),
      error: () => undefined,
    });
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
