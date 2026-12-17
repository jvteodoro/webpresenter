import { DocNode } from '../../../core/scripts/script';

export type ExportFormat = 'pdf' | 'docx' | 'html' | 'md' | 'txt';

export interface ScriptExport {
  title: string;
  startsAt: string | null;
  doc: DocNode;
  /** The document as the editor renders it. */
  html: string;
}

/**
 * Converts the script and downloads the file, or opens the print dialog with the PDF.
 *
 * @param printWindow window already opened for the PDF (null if the browser refused)
 */
export async function exportScript(format: ExportFormat | 'print', script: ScriptExport, printWindow: Window | null = null): Promise<void> {
  switch (format) {
    case 'print':
      return (await import('./pdf')).printPdf(script, printWindow);
    case 'pdf':
      return download(script, 'pdf', await (await import('./pdf')).pdfBlob(script));
    case 'docx':
      return download(script, 'docx', await (await import('./docx')).docxBlob(script));
    case 'html':
      return download(script, 'html', new Blob([(await import('./text')).htmlPage(script)], { type: 'text/html;charset=utf-8' }));
    case 'md':
      return download(script, 'md', new Blob([(await import('./text')).markdown(script.doc)], { type: 'text/markdown;charset=utf-8' }));
    case 'txt':
      return download(script, 'txt', new Blob([(await import('./text')).plainText(script.doc)], { type: 'text/plain;charset=utf-8' }));
  }
}

function download(script: ScriptExport, extension: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${script.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Roteiro'}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
