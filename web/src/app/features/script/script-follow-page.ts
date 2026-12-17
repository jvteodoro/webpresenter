import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { Editor } from '@tiptap/core';
import { catchError, filter, of, switchMap, timer } from 'rxjs';
import { CurrentUser } from '../../core/auth/current-user';
import { EventsApi } from '../../core/events/events-api';
import { LiveAction, LiveItem, isTimeBased, mediaProgress } from '../../core/live/live';
import { LiveApi } from '../../core/live/live-api';
import { LiveStream } from '../../core/live/live-stream';
import { Script, formatDuration, segmentStates } from '../../core/scripts/script';
import { ScriptsApi } from '../../core/scripts/scripts-api';
import { ScriptDocument } from './script-document';
import { showProgress } from './script-extensions';

const REFRESH_MS = 15_000;
const SCALE_KEY = 'webpresenter.script-reading-scale';

/**
 * Reading the script during the event: what was presented is ticked, the current part stands out and
 * stays in view, following the live presentation whoever controls it. Whoever may control the event
 * can also move it from here (buttons, keyboard or a presentation clicker).
 */
@Component({
  selector: 'app-script-follow-page',
  imports: [MatButtonModule, MatIconModule, MatProgressBarModule, MatTooltipModule, RouterLink, ScriptDocument],
  templateUrl: './script-follow-page.html',
  styleUrl: './script-follow-page.scss',
  host: { '(document:keydown)': 'onKey($event)', '(document:visibilitychange)': 'keepAwake()' },
})
export class ScriptFollowPage implements OnInit, OnDestroy {
  /** Route parameter: the event. */
  readonly id = input.required<string>();

  private readonly api = inject(ScriptsApi);
  private readonly events = inject(EventsApi);
  private readonly liveApi = inject(LiveApi);
  private readonly stream = inject(LiveStream);
  private readonly snackBar = inject(MatSnackBar);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly currentUser = inject(CurrentUser);

  protected readonly script = signal<Script | null>(null);
  protected readonly loadError = signal(false);
  protected readonly busy = signal(false);
  protected readonly streamStatus = this.stream.status;
  protected readonly scale = signal(readScale());
  private readonly editor = signal<Editor | null>(null);
  private readonly now = signal(Date.now());
  private ticker: ReturnType<typeof setInterval> | null = null;
  private wakeLock: WakeLockSentinel | null = null;

  /** The live state, when this is the event being presented. */
  protected readonly live = computed(() => {
    const state = this.stream.state();
    return state?.eventId === this.id() ? state : null;
  });
  private readonly states = computed(() => segmentStates(this.script()?.segments ?? [], this.live(), this.id()));
  private readonly currentKey = computed(() => [...this.states()].find(([, s]) => s === 'current')?.[0] ?? null);
  private readonly nextKey = computed(() => [...this.states()].find(([, s]) => s === 'next')?.[0] ?? null);

  protected readonly onScreen = computed<LiveItem | null>(() => {
    const s = this.live();
    return s && s.status !== 'REST' ? (s.items[s.currentIndex] ?? null) : null;
  });
  protected readonly next = computed<LiveItem | null>(() => {
    const s = this.live();
    return s ? (s.items[s.currentIndex + 1] ?? null) : null;
  });
  protected readonly finished = computed(() => {
    const s = this.live();
    return !!s && s.status === 'REST' && s.items.length > 0 && s.currentIndex === s.items.length - 1;
  });
  /** Time left of the song or media: when the narrator comes back in. */
  protected readonly remaining = computed(() => {
    const p = mediaProgress(this.live(), this.onScreen(), this.stream.receivedAt(), this.now());
    return p ? { text: formatDuration(p.duration - p.position), percent: p.percent, soon: p.duration - p.position < 15_000 } : null;
  });
  protected readonly canPause = computed(() => isTimeBased(this.onScreen()));

  constructor() {
    // The text may still be changed during the event.
    timer(REFRESH_MS, REFRESH_MS)
      .pipe(
        filter(() => !!this.editor()),
        switchMap(() => this.api.get(this.id()).pipe(catchError(() => of(null)))),
        takeUntilDestroyed(),
      )
      .subscribe((script) => {
        if (script && script.version !== this.script()?.version) {
          this.show(script);
        }
      });
    effect(() => {
      const editor = this.editor();
      const segments = this.script()?.segments ?? [];
      const states = this.states();
      if (editor) {
        untracked(() => showProgress(editor, { segments, states }));
      }
    });
    // Only when the part changes, so the reader can scroll freely in between.
    effect(() => {
      const key = this.currentKey() ?? this.nextKey();
      if (key && this.editor()) {
        setTimeout(() => this.scrollToCurrent());
      }
    });
  }

  ngOnInit(): void {
    void this.currentUser.load().catch(() => undefined);
    this.stream.attach();
    this.ticker = setInterval(() => this.now.set(Date.now()), 250);
    this.keepAwake();
  }

  ngOnDestroy(): void {
    this.stream.detach();
    if (this.ticker) {
      clearInterval(this.ticker);
    }
    void this.wakeLock?.release();
  }

  protected onReady(editor: Editor): void {
    this.editor.set(editor);
    this.api.get(this.id()).subscribe({ next: (script) => this.show(script), error: () => this.loadError.set(true) });
  }

  private show(script: Script): void {
    if (script.content) {
      this.editor()?.commands.setContent(script.content, { emitUpdate: false });
    }
    this.script.set(script);
  }

  protected scrollToCurrent(): void {
    const sheet = this.host.nativeElement;
    const target = sheet.querySelector('.seg-current') ?? sheet.querySelector('.seg-next');
    target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  protected zoom(by: number): void {
    const scale = Math.min(2.5, Math.max(0.7, Math.round((this.scale() + by) * 10) / 10));
    this.scale.set(scale);
    try {
      localStorage.setItem(SCALE_KEY, String(scale));
    } catch {
      // storage unavailable: the size lasts for this page only
    }
  }

  /** A tablet on the lectern must not turn off; the lock is lost whenever the page is hidden. */
  protected keepAwake(): void {
    if (document.visibilityState === 'visible') {
      navigator.wakeLock?.request('screen').then((lock) => (this.wakeLock = lock), () => undefined);
    }
  }

  protected prepare(): void {
    this.busy.set(true);
    this.events.makeCurrent(this.id()).subscribe({
      next: () => this.busy.set(false),
      error: (e: HttpErrorResponse) => this.fail(e),
    });
  }

  protected send(action: LiveAction): void {
    if (!this.currentUser.canControlLive() || this.busy() || !this.live()) {
      return;
    }
    this.busy.set(true);
    this.liveApi.command(action).subscribe({
      next: (state) => {
        this.stream.apply(state);
        this.busy.set(false);
      },
      error: (e: HttpErrorResponse) => this.fail(e),
    });
  }

  protected togglePause(): void {
    this.send(this.live()?.status === 'PAUSED' ? 'RESUME' : 'PAUSE');
  }

  private fail(e: HttpErrorResponse): void {
    this.busy.set(false);
    this.snackBar.open(e.error?.detail ?? `Comando não executado (${e.status}).`, 'OK', { duration: 4000 });
  }

  /** As on the live page, but arrows and space stay for scrolling the text. */
  protected onKey(event: KeyboardEvent): void {
    const actions: Record<string, LiveAction> = { PageDown: 'NEXT', PageUp: 'PREVIOUS', Escape: 'REST' };
    const action = actions[event.key];
    if (action && this.live() && this.currentUser.canControlLive()) {
      event.preventDefault();
      this.send(action);
    }
  }
}

function readScale(): number {
  try {
    return Number(localStorage.getItem(SCALE_KEY)) || 1;
  } catch {
    return 1;
  }
}
