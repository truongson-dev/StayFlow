import { fitPrintImage, type PrintPaper } from '@repo/shared/lib';

/** Rules the page holds, read as text: its component styles are inserted through the CSSOM, so no style tag has them. */
function pageRules(page: Document) {
  return [...page.styleSheets]
    .flatMap((sheet) => {
      try {
        return [...sheet.cssRules].map((rule) => rule.cssText);
      } catch {
        // A cross-origin sheet does not expose its rules; the paper draws without it.
        return [];
      }
    })
    .join('\n');
}

const millimetres = (pixels: number) => (pixels * 25.4) / 96;
const fontWaitMs = 3000;

/** A paper drawn with the application's components: the page's own styles, fitted to one sheet of `paper`. */
function paperStyles(element: HTMLElement, paper: PrintPaper) {
  const bounds = element.getBoundingClientRect();
  const layout = fitPrintImage(bounds.width, bounds.height, paper);
  return `${pageRules(element.ownerDocument)}
    @page { size: ${layout.pageWidth}mm ${layout.pageHeight}mm; margin: 0; }
    html, body { margin: 0; padding: 0; background: white; }
    body { display: flex; justify-content: center; }
    body > * { flex: none; margin-top: ${layout.y}mm; zoom: ${layout.width / millimetres(bounds.width)}; }`;
}

/**
 * Print the already rendered document snapshot; React has escaped all guest-entered text. A statement carries its own
 * styles; pass `paper` for one that needs the application's.
 */
export async function printDocument(element: HTMLElement | null, title: string, paper?: PrintPaper): Promise<boolean> {
  if (!element) return false;
  const target = window.open('', '_blank', 'popup,width=850,height=1000');
  if (!target) return false;
  try {
    target.opener = null;
    const doc = target.document;
    doc.title = title;
    doc.documentElement.lang = window.document.documentElement.lang;
    const style = doc.createElement('style');
    style.textContent = paper ? paperStyles(element, paper) : 'body { margin: 0; padding: 0; background: white; }';
    doc.head.append(style);
    doc.body.append(doc.importNode(element, true));
    // A font that never arrives must not hold the paper back; it then prints in the fallback font.
    await Promise.race([doc.fonts.ready, new Promise((done) => setTimeout(done, fontWaitMs))]);
    await Promise.all(Array.from(doc.images).map((image) => image.decode()));
    if (target.closed) return false;
    target.addEventListener('afterprint', () => target.close(), { once: true });
    target.focus();
    target.print();
    return true;
  } catch {
    target.close();
    return false;
  }
}
