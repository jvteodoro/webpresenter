import { Component, DestroyRef, ElementRef, ViewEncapsulation, afterNextRender, inject, input, output, viewChild } from '@angular/core';
import { Editor } from '@tiptap/core';
import { CueAttrs } from '../../core/scripts/script';
import { scriptExtensions } from './script-extensions';

/** The script's page: the rich text editor, or (not editable) the document to read and follow. */
@Component({
  selector: 'app-script-document',
  template: `<div #host class="script-sheet" [class.reading]="!editable()"></div>`,
  styleUrl: './script-document.scss',
  // The document is drawn by the editor, outside Angular's scoped styles; every rule is under .script-sheet.
  encapsulation: ViewEncapsulation.None,
})
export class ScriptDocument {
  readonly editable = input(false);
  /** The editor exists: content can be set. */
  readonly ready = output<Editor>();
  /** The document changed by the user's hand. */
  readonly changed = output<void>();
  /** Anything changed, the selection included (to refresh the toolbar). */
  readonly touched = output<void>();
  readonly editCue = output<CueAttrs>();

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');

  constructor() {
    let editor: Editor | undefined;
    afterNextRender(() => {
      editor = new Editor({
        element: this.host().nativeElement,
        editable: this.editable(),
        extensions: scriptExtensions({ onEdit: (cue) => this.editCue.emit(cue) }),
        editorProps: {
          attributes: { 'aria-label': 'Roteiro', role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true', lang: 'pt-BR' },
          handlePaste: (_view, event) => insertPictures(editor!, event.clipboardData?.files),
          handleDrop: (_view, event, _slice, moved) => !moved && insertPictures(editor!, (event as DragEvent).dataTransfer?.files),
        },
        onUpdate: () => this.changed.emit(),
        onTransaction: () => this.touched.emit(),
      });
      this.ready.emit(editor);
    });
    inject(DestroyRef).onDestroy(() => editor?.destroy());
  }
}

/** Puts pictures in the document, reduced to what a printed page needs. Returns whether there were any. */
export function insertPictures(editor: Editor, files: FileList | null | undefined): boolean {
  const pictures = [...(files ?? [])].filter((f) => f.type.startsWith('image/'));
  for (const file of pictures) {
    void reducedPicture(file).then((src) => editor.chain().focus().setImage({ src }).run(), () => undefined);
  }
  return pictures.length > 0;
}

const MAX_SIDE = 1400;

async function reducedPicture(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff'; // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}
