import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { Editor } from '@tiptap/core';
import { firstValueFrom, forkJoin } from 'rxjs';
import { CurrentUser } from '../../core/auth/current-user';
import { EventsApi } from '../../core/events/events-api';
import { CueAttrs, CueKind, DocNode, SEGMENT_ICONS, Script, ScriptSegment, formatDuration, initialDocument, scriptTotals } from '../../core/scripts/script';
import { ScriptsApi } from '../../core/scripts/scripts-api';
import { CueDialogs } from './cue-dialogs';
import { ExportFormat } from './export/export';
import { ScriptDocument } from './script-document';
import { insertCues, updateCue } from './script-extensions';
import { ScriptToolbar } from './script-toolbar';

const SAVE_AFTER_MS = 1200;
const RETRY_AFTER_MS = 5000;

type SaveState = 'saved' | 'pending' | 'saving' | 'offline' | 'conflict';

interface Draft {
  content: DocNode;
  version: number | null;
  at: number;
}

/**
 * The script of an event: a document with the narration where scenes, songs and media are inserted.
 * It saves by itself, and each save updates the event's items on the server.
 */
@Component({
  selector: 'app-script-page',
  imports: [DatePipe, MatButtonModule, MatIconModule, MatMenuModule, MatProgressBarModule, MatTooltipModule, RouterLink, ScriptDocument, ScriptToolbar],
  templateUrl: './script-page.html',
  styleUrl: './script-page.scss',
  host: { '(window:beforeunload)': 'onUnload($event)' },
})
export class ScriptPage implements OnDestroy {
  /** Route parameter: the event. */
  readonly id = input.required<string>();

  private readonly api = inject(ScriptsApi);
  private readonly events = inject(EventsApi);
  private readonly cueDialogs = inject(CueDialogs);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly currentUser = inject(CurrentUser);

  protected readonly script = signal<Script | null>(null);
  protected readonly loadError = signal(false);
  /** Known before the editor is created: roles may still be loading when the page opens. */
  protected readonly canEdit = signal<boolean | null>(null);
  protected readonly editor = signal<Editor | null>(null);
  protected readonly revision = signal(0);
  protected readonly saveState = signal<SaveState>('saved');
  protected readonly exporting = signal(false);
  protected readonly preparing = signal(false);
  protected readonly draft = signal<Draft | null>(null);
  protected readonly segmentIcons = SEGMENT_ICONS;

  protected readonly totals = computed(() => {
    this.revision();
    const editor = this.editor();
    const t = scriptTotals(editor ? (editor.getJSON() as DocNode) : { type: 'doc' });
    return { words: t.words, narration: formatDuration(t.narrationMs), media: formatDuration(t.mediaMs), all: formatDuration(t.narrationMs + t.mediaMs) };
  });
  protected readonly missing = computed(() => (this.script()?.segments ?? []).filter((s) => !s.itemId).length);

  private version: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Changes made while a save was on its way. */
  private dirty = false;
  private saving: Promise<void> | null = null;

  constructor() {
    void this.currentUser.load().catch(() => undefined).then(() => this.canEdit.set(this.currentUser.canEditEvents()));
  }

  ngOnDestroy(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
  }

  /** Before leaving the page: what was typed goes first. Never holds the person here if it cannot. */
  async flush(): Promise<boolean> {
    for (let i = 0; i < 3 && (this.dirty || this.saving) && this.saveState() !== 'conflict'; i++) {
      await (this.saving ?? this.save());
      if (this.saveState() === 'offline') {
        break; // the draft stays in this browser
      }
    }
    return true;
  }

  protected onReady(editor: Editor): void {
    this.editor.set(editor);
    this.load();
  }

  private load(): void {
    const id = this.id();
    forkJoin([this.api.get(id), this.events.get(id)]).subscribe({
      next: ([script, event]) => {
        this.version = script.version;
        this.setContent(script.content ?? initialDocument(event));
        this.script.set(script);
        this.saveState.set('saved');
        this.dirty = false;
        const draft = this.canEdit() ? readDraft(id) : null;
        this.draft.set(draft);
      },
      error: () => this.loadError.set(true),
    });
  }

  /** Replaces the document; undo must not go back to the one before. */
  private setContent(content: DocNode): void {
    this.editor()?.chain().setMeta('addToHistory', false).setContent(content, { emitUpdate: false }).run();
    this.revision.update((n) => n + 1);
  }

  private content(): DocNode {
    return this.editor()!.getJSON() as DocNode;
  }

  // ------------------------------------------------------------------ saving

  protected onChanged(): void {
    this.dirty = true;
    if (this.saveState() === 'conflict' || this.saveState() === 'saving') {
      return;
    }
    this.saveState.set('pending');
    this.schedule(SAVE_AFTER_MS);
  }

  private schedule(ms: number): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => void this.save(), ms);
  }

  /** Sends the document; one request at a time. */
  private save(): Promise<void> {
    return (this.saving ??= this.send().finally(() => (this.saving = null)));
  }

  private async send(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const content = this.content();
    this.dirty = false;
    this.saveState.set('saving');
    try {
      const saved = await firstValueFrom(this.api.save(this.id(), content, this.version));
      this.version = saved.version;
      this.script.set(saved);
      forgetDraft(this.id());
      if (this.dirty) {
        this.saveState.set('pending');
        this.schedule(SAVE_AFTER_MS);
      } else {
        this.saveState.set('saved');
      }
    } catch (e) {
      this.dirty = true;
      this.keepDraft(this.content());
      const error = e as HttpErrorResponse;
      if (error.status === 409) {
        this.saveState.set('conflict');
      } else {
        this.saveState.set('offline');
        if (error.status === 400) {
          this.snackBar.open(`Não foi possível salvar: ${error.error?.detail ?? 'conteúdo inválido'}.`, 'OK', { duration: 8000 });
        } else {
          this.schedule(RETRY_AFTER_MS);
        }
      }
    }
  }

  /** Conflict: keeps what is on this page, replacing the other person's version. */
  protected keepMine(): void {
    this.api.get(this.id()).subscribe((theirs) => {
      this.version = theirs.version;
      this.dirty = true;
      void this.save();
    });
  }

  /** Conflict: takes the other person's version (this page's text stays as a draft to recover). */
  protected takeTheirs(): void {
    this.load();
  }

  protected recoverDraft(): void {
    const draft = this.draft();
    if (draft) {
      this.setContent(draft.content);
      this.draft.set(null);
      this.onChanged();
    }
  }

  protected discardDraft(): void {
    forgetDraft(this.id());
    this.draft.set(null);
  }

  private keepDraft(content: DocNode): void {
    try {
      localStorage.setItem(draftKey(this.id()), JSON.stringify({ content, version: this.version, at: Date.now() } satisfies Draft));
    } catch {
      // storage full or unavailable: the page itself still has the text
    }
  }

  protected onUnload(event: BeforeUnloadEvent): void {
    if (this.dirty || this.saveState() === 'saving') {
      event.preventDefault();
    }
  }

  // ------------------------------------------------------------------ cues

  protected insertCue(kind: CueKind): void {
    const editor = this.editor();
    if (editor) {
      this.cueDialogs.open(kind).subscribe((cues) => insertCues(editor, cues));
    }
  }

  protected editCue(cue: CueAttrs): void {
    this.cueDialogs.open(cue.kind, cue).subscribe((cues) => updateCue(this.editor()!, cues[0]));
  }

  /** Scrolls to a part of the document. */
  protected goTo(segment: ScriptSegment): void {
    const cue = segment.key.replace(/:n$/, '');
    const sheet = this.editor()?.view.dom;
    const target = sheet?.querySelector(`[data-cue-id="${CSS.escape(cue)}"]`) ?? sheet?.firstElementChild;
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  // ------------------------------------------------------------------ actions

  protected async export(format: ExportFormat | 'print'): Promise<void> {
    const script = this.script();
    if (!script) {
      return;
    }
    this.exporting.set(true);
    // Opened in the click itself: later, the browser would block it as a pop-up.
    const printWindow = format === 'print' ? window.open('', '_blank') : null;
    try {
      // The converters are large: loaded only when used.
      const { exportScript } = await import('./export/export');
      await exportScript(format, { title: script.title, startsAt: script.startsAt, doc: this.content(), html: this.editor()!.getHTML() }, printWindow);
    } catch (e) {
      printWindow?.close();
      console.error('export failed', e);
      this.snackBar.open('Não foi possível exportar o documento.', 'OK', { duration: 5000 });
    } finally {
      this.exporting.set(false);
    }
  }

  protected async prepare(): Promise<void> {
    this.preparing.set(true);
    await this.flush();
    if (!this.dirty) {
      this.events.makeCurrent(this.id()).subscribe({
        next: () => {
          this.script.update((s) => s && { ...s, current: true });
          this.preparing.set(false);
          this.snackBar.open('Os players estão baixando as mídias deste evento.', 'OK', { duration: 4000 });
        },
        error: (e: HttpErrorResponse) => {
          this.preparing.set(false);
          this.snackBar.open(`Não foi possível preparar os players (${e.status}).`, 'OK', { duration: 5000 });
        },
      });
    } else {
      this.preparing.set(false);
    }
  }
}

function draftKey(eventId: string): string {
  return `webpresenter.script-draft.${eventId}`;
}

function readDraft(eventId: string): Draft | null {
  try {
    return JSON.parse(localStorage.getItem(draftKey(eventId)) ?? 'null') as Draft | null;
  } catch {
    return null;
  }
}

function forgetDraft(eventId: string): void {
  try {
    localStorage.removeItem(draftKey(eventId));
  } catch {
    // storage unavailable
  }
}
