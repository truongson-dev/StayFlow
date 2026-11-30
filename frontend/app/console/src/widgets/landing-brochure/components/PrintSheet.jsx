import { PAGES } from '../pages/index.js';

/**
 * Ban xep thang 16 trang dung cho lenh in / xuat PDF.
 * Chi duoc mount khi nguoi dung bam nut PDF (xem App.jsx) — mount san
 * thi 16 trang deu nam trong DOM ca phien, nang vo ich.
 *
 * Moi thu ve kich thuoc/ti le nam trong styles/print-pdf.css.
 */
export default function PrintSheet() {
  return (
    <div className="print-sheet" aria-hidden="true">
      {PAGES.map(({ n, Component }) => (
        <div className="print-sheet__page" key={n} data-page={n}>
          <Component />
        </div>
      ))}
    </div>
  );
}
