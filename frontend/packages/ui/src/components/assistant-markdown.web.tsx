import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { AssistantCitation, AssistantTable } from './assistant-chat.web';

type Citation = { actionId: string; label: string };
type Sources = { citations?: readonly Citation[]; onOpenCitation?: (actionId: string) => void };
function inline(text: string, sources: Sources): ReactNode {
  const linked = text.split(/(\[(?:\\.|[^\]\n])+\]\(cite:[a-zA-Z0-9_-]+\))/g);
  if (linked.length > 1)
    return linked.map((part, index) => {
      const match = /^\[([\s\S]+)\]\(cite:([a-zA-Z0-9_-]+)\)$/.exec(part);
      if (!match) return <Fragment key={index}>{inline(part, sources)}</Fragment>;
      const citation = sources.citations?.find((value) => value.actionId === match[2]);
      return citation && sources.onOpenCitation ? (
        <AssistantCitation
          key={index}
          label={citation.label}
          onOpen={() => sources.onOpenCitation?.(citation.actionId)}
        />
      ) : (
        <Fragment key={index}>{match[1]}</Fragment>
      );
    });
  return text
    .split(/(\\[\\`*_{}[\]()#!|]|`[^`\n]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g)
    .map((part, i) =>
      /^\\[\\`*_{}[\]()#!|]$/.test(part) ? (
        <Fragment key={i}>{part.slice(1)}</Fragment>
      ) : part.startsWith('**') && part.endsWith('**') ? (
        <strong key={i}>{part.slice(2, -2)}</strong>
      ) : part.startsWith('`') && part.endsWith('`') ? (
        <code key={i}>{part.slice(1, -1)}</code>
      ) : part.startsWith('*') && part.endsWith('*') && part.length > 2 ? (
        <em key={i}>{part.slice(1, -1)}</em>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    );
}
/** Deliberately small markdown subset. Interactive actions come exclusively from typed citations. */
export function AssistantMarkdown({
  text,
  moreLabel,
  lessLabel,
  locale,
  timeZone,
  reveal = false,
  ...sources
}: {
  reveal?: boolean;
  text: string;
  moreLabel?: string;
  lessLabel?: string;
  locale?: string;
  timeZone?: string;
} & Sources) {
  const [visible, setVisible] = useState(reveal ? 0 : text.length);
  useEffect(() => {
    if (!reveal || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisible(text.length);
      return;
    }
    let count = 0;
    const tick = window.setInterval(() => {
      count = Math.min(text.length, count + Math.max(24, Math.ceil(text.length / 30)));
      setVisible(count);
      if (count === text.length) window.clearInterval(tick);
    }, 20);
    return () => window.clearInterval(tick);
  }, [reveal, text]);
  // Reveal only the already validated answer. Do not show incomplete link syntax or action IDs.
  const shown = reveal ? text.slice(0, visible).replace(/\[[^\]]*(?:\]\(cite:[^)]*)?$/, '') : text;
  // Presentation only: preserve the exact amount; never infer a currency from a bare number.
  const money = (value: string) =>
    /^-?\d+(?:\.\d{1,2})?$/.test(value) && Math.abs(Number(value)) <= Number.MAX_SAFE_INTEGER
      ? new Intl.NumberFormat(locale ?? 'vi-VN', { maximumFractionDigits: 2 }).format(Number(value))
      : value;
  const readable = timeZone
    ? shown.replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})\b/g, (value) => {
        const date = new Date(value);
        return Number.isNaN(date.getTime())
          ? value
          : new Intl.DateTimeFormat(locale ?? 'vi-VN', {
              timeZone,
              hour: '2-digit',
              minute: '2-digit',
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
            }).format(date);
      })
    : shown;
  const lines = readable.split('\n');
  const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (!line.trim()) continue;
    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      while (i + 1 < lines.length && !/^\s*```\s*$/.test(lines[i + 1] ?? '')) code.push(lines[++i] ?? '');
      if (i + 1 < lines.length) i++;
      blocks.push(
        <pre key={i}>
          <code>{code.join('\n')}</code>
        </pre>,
      );
    } else if (line.includes('|') && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? '')) {
      const cells = (value: string) =>
        value
          .replace(/^\s*\||\|\s*$/g, '')
          .split(/(?<!\\)\|/)
          .map((cell) => cell.trim());
      const headers = cells(line).slice(0, 6);
      const rows: { id: string; cells: ReactNode[] }[] = [];
      i++;
      while (i + 1 < lines.length && lines[i + 1]?.includes('|')) {
        i++;
        if (rows.length < 20)
          rows.push({
            id: String(i),
            cells: cells(lines[i] ?? '')
              .slice(0, headers.length)
              .map((cell, column) =>
                inline(/₫|\(đ\)|VNĐ|VND/i.test(headers[column] ?? '') ? money(cell) : cell, sources),
              ),
          });
      }
      blocks.push(
        <AssistantTable
          key={i}
          label="Kết quả tra cứu"
          headers={headers}
          rows={rows}
          previewRows={5}
          moreLabel={moreLabel}
          lessLabel={lessLabel}
        />,
      );
    } else if (/^### /.test(line)) {
      blocks.push(<h3 key={i}>{inline(line.slice(4), sources)}</h3>);
    } else if (/^## /.test(line)) {
      blocks.push(<h2 key={i}>{inline(line.slice(3), sources)}</h2>);
    } else if (/^# /.test(line)) {
      blocks.push(
        <p key={i}>
          <strong>{inline(line.replace(/^#{1,3} /, ''), sources)}</strong>
        </p>,
      );
    } else if (/^\d+[.)] /.test(line)) {
      const start = Number.parseInt(line, 10);
      const items = [line.replace(/^\d+[.)] /, '')];
      while (/^\d+[.)] /.test(lines[i + 1] ?? '')) items.push((lines[++i] ?? '').replace(/^\d+[.)] /, ''));
      blocks.push(
        <ol key={i} start={Number.isSafeInteger(start) ? start : 1}>
          {items.map((item, index) => (
            <li key={index}>{inline(item, sources)}</li>
          ))}
        </ol>,
      );
    } else if (/^[-*+] /.test(line)) {
      const items = [line.slice(2)];
      while (/^[-*+] /.test(lines[i + 1] ?? '')) items.push((lines[++i] ?? '').slice(2));
      blocks.push(
        <ul key={i}>
          {items.map((item, index) => (
            <li key={index}>{inline(item, sources)}</li>
          ))}
        </ul>,
      );
    } else blocks.push(<p key={i}>{inline(line, sources)}</p>);
  }
  return <>{blocks}</>;
}
