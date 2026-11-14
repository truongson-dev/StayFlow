import { fitPrintImage, type PrintPaper } from '@repo/shared/lib';

async function capture(element: HTMLElement, paper: PrintPaper) {
  const { toPng } = await import('html-to-image');
  await element.ownerDocument.fonts.ready;
  await Promise.all(Array.from(element.querySelectorAll('img')).map((image) => image.decode()));
  const bounds = element.getBoundingClientRect();
  const layout = fitPrintImage(bounds.width, bounds.height, paper);
  const image = await toPng(element, {
    pixelRatio: 4,
    filter: (node) => !(node instanceof HTMLElement && node.hasAttribute('data-print-ignore')),
    backgroundColor: element.ownerDocument.defaultView?.getComputedStyle(element).backgroundColor,
    width: bounds.width,
    height: bounds.height,
    includeQueryParams: true,
  });
  return { image, layout };
}

/** A regular browser window owns the native print dialog; no panel-only printing. */
export async function printElement(element: HTMLElement, title: string, paper: PrintPaper) {
  const host = element.ownerDocument.defaultView;
  if (!host) throw new Error('Print source is no longer available.');
  // Open synchronously inside the click gesture, before awaiting assets.
  const target = host.open('', '_blank', 'popup,width=800,height=900');
  if (!target) throw new Error('The browser blocked the print window.');
  try {
    target.document.title = title;
    const { image, layout } = await capture(element, paper);
    if (target.closed) return;
    const doc = target.document;
    const css = doc.createElement('style');
    css.textContent = `@page { size: ${layout.pageWidth}mm ${layout.pageHeight}mm; margin: 0; }
      html, body { margin: 0; padding: 0; }
      body { display: flex; justify-content: center; }
      img { display: block; margin-top: ${layout.y}mm; width: ${layout.width}mm; height: ${layout.height}mm; }`;
    doc.head.append(css);
    const content = doc.createElement('img');
    content.alt = title;
    content.src = image;
    doc.body.append(content);
    await content.decode();
    if (target.closed) return;
    target.addEventListener('afterprint', () => target.close(), { once: true });
    target.focus();
    target.print();
  } catch (error) {
    target.close();
    throw error;
  }
}

/** Generate and download locally; this path never opens the print dialog. */
export async function downloadElementPdf(element: HTMLElement, filename: string, paper: PrintPaper) {
  const [{ jsPDF }, { image, layout }] = await Promise.all([import('jspdf'), capture(element, paper)]);
  const pdf = new jsPDF({
    unit: 'mm',
    format: [layout.pageWidth, layout.pageHeight],
    orientation: layout.pageWidth > layout.pageHeight ? 'landscape' : 'portrait',
    compress: true,
  });
  pdf.addImage(image, 'PNG', layout.x, layout.y, layout.width, layout.height);
  await pdf.save(filename, { returnPromise: true });
}
