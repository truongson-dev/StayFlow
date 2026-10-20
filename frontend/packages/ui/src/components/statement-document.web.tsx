import { useId, type Ref } from 'react';

export interface StatementDocumentData {
  title: string;
  subtitle: string;
  issuer?: { name: string; lines: readonly string[] };
  status: string;
  metadata: readonly { label: string; value: string }[];
  sections: readonly {
    title: string;
    columns: readonly { label: string; numeric?: boolean }[];
    rows: readonly { id: string; cells: readonly string[] }[];
    emptyMessage: string;
    note?: string;
  }[];
  totals: readonly { label: string; value: string; emphasis?: boolean }[];
  balance: { label: string; value: string };
  footer: string;
}

// A document is deliberately white paper with black ink, independent of the app theme.
// Keep these rules inside the cloned article so preview and print use the same layout.
const styles = `
.di-statement { color-scheme: light; color: #18212b; background: #fff; font: 14px/1.5 Arial, sans-serif; padding: 24px; overflow-wrap: anywhere; }
.di-statement * { box-sizing: border-box; }
.di-statement header { display: flex; justify-content: space-between; gap: 24px; flex-wrap: wrap; border-bottom: 2px solid #18212b; padding-bottom: 20px; }
.di-statement h1 { margin: 0; font-size: 24px; line-height: 1.2; }
.di-statement h2 { margin: 24px 0 10px; font-size: 15px; }
.di-statement p { margin: 4px 0; white-space: pre-line; }
.di-statement .issuer { flex: 1 1 180px; }
.di-statement .issuer strong { font-size: 18px; }
.di-statement .heading { flex: 1 1 200px; text-align: right; }
.di-statement .secondary { color: #53616d; font-size: 12px; }
.di-statement .status { display: inline-block; margin-top: 10px; font-weight: 700; }
.di-statement dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 24px; margin: 22px 0; }
.di-statement dl div { min-width: 0; }
.di-statement dt { color: #53616d; font-size: 12px; }
.di-statement dd { margin: 2px 0 0; white-space: pre-line; }
.di-statement .table-scroll { overflow-x: auto; }
.di-statement table { width: 100%; border-collapse: collapse; text-align: left; }
.di-statement .entries { min-width: 560px; }
.di-statement th { border-bottom: 1px solid #88939c; padding: 8px 6px; font-size: 11px; color: #53616d; font-weight: 600; vertical-align: bottom; }
.di-statement td { padding: 10px 6px; border-bottom: 1px solid #e1e5e8; vertical-align: top; white-space: pre-line; }
.di-statement .number { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.di-statement .totals { margin: 22px 0 0 auto; max-width: 360px; }
.di-statement .totals th { font-size: 13px; color: inherit; font-weight: 400; border: 0; }
.di-statement .totals td { border: 0; }
.di-statement .total th, .di-statement .total td { border-top: 1px solid #88939c; font-weight: 700; }
.di-statement .balance th, .di-statement .balance td { border-top: 2px solid #18212b; border-bottom: 2px solid #18212b; font-size: 16px; font-weight: 700; padding-top: 12px; padding-bottom: 12px; }
.di-statement footer { border-top: 1px solid #e1e5e8; margin-top: 28px; padding-top: 12px; font-size: 11px; color: #53616d; white-space: pre-line; }
@media screen and (max-width: 600px) {
  .di-statement { padding: 12px; }
  .di-statement .heading { text-align: left; }
  .di-statement dl { gap: 12px; }
}
@page { size: A4; margin: 15mm; }
@media print {
  .di-statement { padding: 0; font-size: 10pt; }
  .di-statement .table-scroll { overflow: visible; }
  .di-statement .entries { min-width: 0; }
  .di-statement thead { display: table-header-group; }
  .di-statement tr, .di-statement header, .di-statement dl, .di-statement .totals, .di-statement footer { break-inside: avoid; }
  .di-statement h2 { break-after: avoid; }
  .di-statement .totals { max-width: 90mm; }
}
`;

/** Data-only document presentation; no billing calculations, branding guesses or print side effects. */
export function StatementDocument({ data, ref }: { data: StatementDocumentData; ref?: Ref<HTMLElement> }) {
  const id = useId();
  return (
    <article className="di-statement" ref={ref} aria-labelledby={`${id}-title`}>
      <style>{styles}</style>
      <header>
        {data.issuer && (
          <div className="issuer">
            <strong>{data.issuer.name}</strong>
            {data.issuer.lines.map((line, index) => (
              <p className="secondary" key={index}>
                {line}
              </p>
            ))}
          </div>
        )}
        <div className="heading">
          <h1 id={`${id}-title`}>{data.title}</h1>
          <p className="secondary">{data.subtitle}</p>
          <p className="status">{data.status}</p>
        </div>
      </header>
      <dl>
        {data.metadata.map((item) => (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
      {data.sections.map((section, index) => (
        <section key={index} aria-labelledby={`${id}-section-${index}`}>
          <h2 id={`${id}-section-${index}`}>{section.title}</h2>
          {section.rows.length ? (
            <div className="table-scroll" tabIndex={0} role="region" aria-label={section.title}>
              <table className="entries" aria-labelledby={`${id}-section-${index}`}>
                <thead>
                  <tr>
                    {section.columns.map((column, i) => (
                      <th key={i} scope="col" className={column.numeric ? 'number' : undefined}>
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {section.rows.map((row) => (
                    <tr key={row.id}>
                      {row.cells.map((cell, i) => (
                        <td key={i} className={section.columns[i]?.numeric ? 'number' : undefined}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="secondary">{section.emptyMessage}</p>
          )}
          {section.note && <p className="secondary">{section.note}</p>}
        </section>
      ))}
      <table className="totals" aria-label={data.balance.label}>
        <tbody>
          {data.totals.map((row) => (
            <tr key={row.label} className={row.emphasis ? 'total' : undefined}>
              <th scope="row">{row.label}</th>
              <td className="number">{row.value}</td>
            </tr>
          ))}
          <tr className="balance">
            <th scope="row">{data.balance.label}</th>
            <td className="number">{data.balance.value}</td>
          </tr>
        </tbody>
      </table>
      <footer>{data.footer}</footer>
    </article>
  );
}
