import { Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Editor } from '@tiptap/core';
import { filter } from 'rxjs';
import { CUE_KINDS, CueKind } from '../../core/scripts/script';
import { TextPromptDialog, TextPromptDialogData } from '../../shared/dialogs/text-prompt-dialog';
import { insertPictures } from './script-document';

/** Fonts with a match in the PDF (see export/pdf.ts). */
const FONTS = [
  { label: 'Roboto', value: '' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Courier New', value: '"Courier New", Courier, monospace' },
];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60];
const DEFAULT_SIZE = 12;
const TEXT_COLORS = ['#1f1f1f', '#5f6368', '#b3261e', '#c26401', '#8a6d00', '#1e7d34', '#00796b', '#0b57d0', '#6b3fa0', '#ad1457'];
const MARKER_COLORS = ['#fff59d', '#ffcc80', '#ffab91', '#f48fb1', '#ce93d8', '#90caf9', '#80deea', '#a5d6a7'];

/** Formatting of the script and, in the second row, what can be inserted in the event. */
@Component({
  selector: 'app-script-toolbar',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './script-toolbar.html',
  styleUrl: './script-toolbar.scss',
})
export class ScriptToolbar {
  readonly editor = input.required<Editor>();
  /** Changes with every editor transaction, so the buttons show the state at the cursor. */
  readonly revision = input.required<number>();
  readonly insertCue = output<CueKind>();

  private readonly dialog = inject(MatDialog);

  protected readonly fonts = FONTS;
  protected readonly sizes = SIZES;
  protected readonly textColors = TEXT_COLORS;
  protected readonly markerColors = MARKER_COLORS;
  protected readonly cueKinds = CUE_KINDS;
  protected readonly cueOrder: CueKind[] = ['SCENE', 'SONG', 'MEDIA', 'BACKGROUND', 'EFFECT', 'SLIDE'];

  protected readonly at = computed(() => {
    this.revision();
    const e = this.editor();
    const style = e.getAttributes('textStyle');
    const heading = [1, 2, 3].find((level) => e.isActive('heading', { level })) ?? 0;
    return {
      heading,
      font: FONTS.find((f) => f.value === (style['fontFamily'] ?? ''))?.value ?? '',
      size: parseFloat(style['fontSize']) || [DEFAULT_SIZE, 24, 18, 14][heading],
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      link: e.isActive('link'),
      align: ['center', 'right', 'justify'].find((a) => e.isActive({ textAlign: a })) ?? 'left',
      bullets: e.isActive('bulletList'),
      numbers: e.isActive('orderedList'),
      tasks: e.isActive('taskList'),
      quote: e.isActive('blockquote'),
      note: e.isActive('note'),
      table: e.isActive('table'),
      undo: e.can().undo(),
      redo: e.can().redo(),
    };
  });
  protected readonly alignIcon = computed(() => `format_align_${this.at().align}`);

  protected chain() {
    return this.editor().chain().focus();
  }

  protected setHeading(level: number): void {
    const chain = this.chain();
    (level ? chain.setHeading({ level: level as 1 | 2 | 3 }) : chain.setParagraph()).run();
  }

  protected setFont(value: string): void {
    (value ? this.chain().setFontFamily(value) : this.chain().unsetFontFamily()).run();
  }

  protected setSize(value: string): void {
    this.chain().setFontSize(`${value}pt`).run();
  }

  protected setLineHeight(value: string | null): void {
    this.chain().updateAttributes('paragraph', { lineHeight: value }).updateAttributes('heading', { lineHeight: value }).run();
  }

  protected toggleNote(): void {
    if (this.at().note) {
      this.chain().lift('note').run();
    } else {
      this.chain().wrapIn('note').run();
    }
  }

  protected editLink(): void {
    const current = this.editor().getAttributes('link')['href'] as string | undefined;
    if (current) {
      this.chain().extendMarkRange('link').unsetLink().run();
      return;
    }
    this.dialog
      .open<TextPromptDialog, TextPromptDialogData, string>(TextPromptDialog, {
        data: { title: 'Inserir link', label: 'Endereço', value: 'https://', maxLength: 2000 },
      })
      .afterClosed()
      .pipe(filter((href): href is string => !!href && href !== 'https://'))
      .subscribe((href) => {
        if (this.editor().state.selection.empty) {
          this.chain().insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
        } else {
          this.chain().setLink({ href }).run();
        }
      });
  }

  protected pickPictures(event: Event): void {
    const field = event.target as HTMLInputElement;
    insertPictures(this.editor(), field.files);
    field.value = '';
  }
}
