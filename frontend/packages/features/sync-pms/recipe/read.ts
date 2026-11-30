import type { AriaNode, BrowserObservation } from '@repo/shared/platform';

/** A table read by its column headers: each record field names the header of its column, as the page shows it. */
export type TableSpec = { columns: Record<string, string> };
/** A form read by its labels: each field names the label shown next to its value. */
export type FormSpec = { fields: Record<string, string> };
/**
 * A record's detail read by its labels: each field names a label and which number of its value it is, counted from 1
 * ("Sức chứa tiêu chuẩn" 2 is the children in "1 người lớn, 2 trẻ em"). A `zero` field the detail shows no number for
 * is 0 ("2 người lớn" has no children), whether or not it was learned.
 */
export type DetailSpec = { fields: Record<string, { label: string; at: number }>; zero?: readonly string[] };

type Node = Exclude<AriaNode, string>;
const CELLS = new Set(['gridcell', 'cell', 'rowheader', 'columnheader']);
const INPUTS = new Set(['textbox', 'combobox', 'spinbutton', 'searchbox']);
const TABLES = new Set(['grid', 'table', 'treegrid']);

/** Page words as a reader compares them: NFC (KiotViet sends NFD), no icon glyphs, single spaces. */
export const pageWords = (value: unknown) =>
  typeof value === 'string'
    ? value
        .normalize('NFC')
        .replace(/\p{Co}/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
    : '';
const same = (left: string, right: string) => pageWords(left).toLowerCase() === pageWords(right).toLowerCase();
const nodes = (items: AriaNode[] | undefined) =>
  (items ?? []).filter((item): item is Node => !!item && typeof item === 'object');

/** What a node shows: its name, else its text, else the words of what it holds. */
function shown(node: AriaNode): string {
  if (typeof node === 'string') return pageWords(node);
  const own = pageWords(node.name) || pageWords(node.text);
  if (own) return own;
  return pageWords((node.children ?? []).map(shown).filter(Boolean).join(' '));
}

function* walk(items: AriaNode[], parent?: Node): Generator<{ node: Node; parent?: Node }> {
  for (const node of nodes(items)) {
    yield { node, parent };
    yield* walk(node.children ?? [], node);
  }
}

/** The rows of `table` itself, in page order: not those of a table one of its cells holds (a record's detail). */
function* rows(table: Node): Generator<Node> {
  const visit = function* (items: AriaNode[] | undefined): Generator<Node> {
    for (const node of nodes(items)) {
      if (node.role === 'row') yield node;
      else if (!TABLES.has(node.role) && !CELLS.has(node.role)) yield* visit(node.children);
    }
  };
  yield* visit(table.children);
}

const cellsOf = (row: Node) => nodes(row.children).filter((cell) => CELLS.has(cell.role));

/**
 * A record of a table and where the page shows it: its row (`ref`, a row the page lets a person open) and the detail
 * the page shows right after it, when that record is opened.
 */
export type TableRow = { record: Record<string, string>; frameId: number; ref?: string; detail?: Node };

/**
 * The records of the first table whose header row holds every column the spec names, in page order, as `TableRow`s.
 * A cell sits under the header at the same position in its row, so a record's row has as many cells as the header
 * row; a row with another number (the detail of the record above it, opened in the table, or a caption across the
 * columns) is not a record, and the first such row after a record is that record's detail. Null when no table on the
 * page holds all the columns.
 */
export function tableRows(observation: BrowserObservation, spec: TableSpec): TableRow[] | null {
  const wanted = Object.entries(spec.columns);
  for (const frame of observation.frames)
    for (const { node } of walk(frame.tree)) {
      if (!TABLES.has(node.role)) continue;
      let index: Array<[string, number]> | undefined;
      let width = 0;
      const found: TableRow[] = [];
      for (const row of rows(node)) {
        const cells = cellsOf(row);
        if (!index) {
          if (!cells.length || !cells.every((cell) => cell.role === 'columnheader')) continue;
          const headers = cells.map(shown);
          const at = wanted.map(([field, header]) => [field, headers.findIndex((name) => same(name, header))]);
          if (at.some(([, column]) => column === -1)) break;
          index = at as Array<[string, number]>;
          width = cells.length;
          continue;
        }
        if (cells.some((cell) => cell.role === 'columnheader')) continue;
        if (cells.length !== width) {
          const above = found.at(-1);
          if (above && !above.detail) above.detail = row;
          continue;
        }
        found.push({
          record: Object.fromEntries(index.map(([field, at]) => [field, shown(cells[at]!)])),
          frameId: frame.frameId,
          ...(typeof row.ref === 'string' ? { ref: row.ref } : {}),
        });
      }
      if (index) return found;
    }
  return null;
}

/** The records of the table `tableRows` finds, in page order. */
export function readTable(observation: BrowserObservation, spec: TableSpec): Array<Record<string, string>> | null {
  return tableRows(observation, spec)?.map((row) => row.record) ?? null;
}

/** A column a page shows: its header and the first values under it. */
export type TableColumn = { header: string; samples: string[] };

/**
 * The columns of the first table with a header row (the table `readTable` reads when a spec names its headers), each
 * with up to `samples` values of its first rows. A header the row shows twice is left out: no spec can name it. Null
 * when the page shows no table with a header row.
 */
export function tableColumns(observation: BrowserObservation, samples = 3): TableColumn[] | null {
  for (const frame of observation.frames)
    for (const { node } of walk(frame.tree)) {
      if (!TABLES.has(node.role)) continue;
      let columns: TableColumn[] | undefined;
      let read = 0;
      for (const row of rows(node)) {
        const cells = cellsOf(row);
        if (!columns) {
          if (!cells.length || !cells.every((cell) => cell.role === 'columnheader')) continue;
          columns = cells.map((cell) => ({ header: shown(cell), samples: [] }));
          continue;
        }
        // Only records' rows (as `tableRows` reads them) give samples.
        if (read >= samples || cells.length !== columns.length || cells.some((cell) => cell.role === 'columnheader'))
          continue;
        read++;
        columns.forEach((column, at) => {
          const value = cells[at] ? shown(cells[at]) : '';
          if (value) column.samples.push(value);
        });
      }
      if (columns) {
        const seen = columns.map((column) => column.header.toLowerCase());
        return columns.filter(
          (column, at) => column.header && seen.indexOf(column.header.toLowerCase()) === seen.lastIndexOf(seen[at]!),
        );
      }
    }
  return null;
}

/**
 * A number a page shows about a list, found by the words right before it (`before`: "trên tổng số" 37 in "1 - 15 trên
 * tổng số 37 phòng", "of" 4 in "1–4 of 4") or right after it (`after`: 4 "records", 10 "bản ghi" in "Hiển thị 10 bản
 * ghi"). No words of any PMS are in code: a learning run learns which words a page uses (a FIELD question).
 */
export type CountedBy = { before: string } | { after: string };
/**
 * Where a list's number is looked for. A table row's number is a record's value, never the list's. `selectors`: also
 * in a value a person picks (a combobox, a listbox), where a page shows how many records it shows per page; a count
 * of what the list holds is stated, never picked, so it is read with `selectors` false.
 */
type CountScope = { selectors: boolean };
const PICKED = new Set([...INPUTS, 'listbox']);
const outOfScope = (node: Node, scope: CountScope) =>
  node.role === 'row' || (!scope.selectors && PICKED.has(node.role));
const NUMBER = String.raw`(\d{1,3}(?:[.,]\d{3})+|\d+)`;
const parseCount = (digits: string) => Number(digits.replace(/[.,]/g, ''));

/** The nodes in `scope`, in page order, each with whether it lies within a value a person picks. */
function* scoped(items: AriaNode[], scope: CountScope, picked = false): Generator<{ node: Node; picked: boolean }> {
  for (const node of nodes(items)) {
    if (outOfScope(node, scope)) continue;
    const inside = picked || PICKED.has(node.role);
    yield { node, picked: inside };
    yield* scoped(node.children ?? [], scope, inside);
  }
}

/** What a node shows as `shown` does, without what lies out of `scope`. */
function scopedWords(node: AriaNode, scope: CountScope): string {
  if (typeof node === 'string') return pageWords(node);
  const own = pageWords(node.name) || pageWords(node.text);
  if (own) return own;
  return pageWords(
    (node.children ?? [])
      .map((child) => (typeof child !== 'string' && outOfScope(child, scope) ? '' : scopedWords(child, scope)))
      .filter(Boolean)
      .join(' '),
  );
}

/**
 * The number a page shows by `counted`'s words: in the first node in `scope`, in page order, whose words hold them
 * with a whole number right after them (`before`) or right before them (`after`). Thousands separators are dropped.
 * Null when the page shows no such number.
 */
export function readCount(observation: BrowserObservation, counted: CountedBy, scope: CountScope): number | null {
  const wanted = pageWords('before' in counted ? counted.before : counted.after).toLowerCase();
  if (!wanted) return null;
  const after = new RegExp(String.raw`^\s*${NUMBER}(?![.,]?\d)`);
  const before = new RegExp(String.raw`(?<![\d.,])${NUMBER}\s*$`);
  for (const frame of observation.frames)
    for (const { node } of scoped(frame.tree, scope)) {
      const words = scopedWords(node, scope).toLowerCase();
      for (const at of wordsAt(words, wanted)) {
        const number =
          'before' in counted ? after.exec(words.slice(at + wanted.length)) : before.exec(words.slice(0, at));
        if (number?.[1]) return parseCount(number[1]);
      }
    }
  return null;
}

/** Where `wanted` stands in `words` as whole words ("to" in "1 to 4", not in "total"). */
function* wordsAt(words: string, wanted: string): Generator<number> {
  const part = /[\p{L}\p{N}]/u;
  for (let at = words.indexOf(wanted); at !== -1; at = words.indexOf(wanted, at + 1)) {
    const end = at + wanted.length;
    if (part.test(words[at - 1] ?? '') && part.test(wanted[0]!)) continue;
    if (part.test(words[end] ?? '') && part.test(wanted.at(-1)!)) continue;
    yield at;
  }
}

/**
 * A number a page shows about a list, as offered to learn from: the words it is read by, the node's text with that
 * number in brackets ("1 - 2 trên tổng số [2] hạng phòng", so two equal numbers of one text stay apart), the number,
 * whether it lies within a value a person picks, and the node that shows it (`at`, when the page gives it a ref).
 */
export type CountPhrase = {
  counted: CountedBy;
  text: string;
  count: number;
  selector: boolean;
  at?: { frameId: number; ref: string };
};

/**
 * The numbers a page shows about a list, in page order, each by the words right before it, else those right after it:
 * only words that `readCount` reads back to that same number, one way per number, at most `limit`.
 */
export function countPhrases(observation: BrowserObservation, scope: CountScope, limit = 30): CountPhrase[] {
  const found: CountPhrase[] = [];
  for (const frame of observation.frames)
    for (const { node, picked } of scoped(frame.tree, scope)) {
      const texts = [
        pageWords(node.name) || pageWords(node.text),
        ...(node.children ?? []).map((child) => (typeof child === 'string' ? pageWords(child) : '')),
      ];
      for (const text of texts) {
        const matches = [...text.matchAll(new RegExp(String.raw`${NUMBER}(?![.,]?\d)`, 'g'))];
        matches.forEach((match, at) => {
          const end = match.index + match[0].length;
          const previous = matches[at - 1];
          const count = parseCount(match[1]!);
          const counted = [
            { before: text.slice(previous ? previous.index + previous[0].length : 0, match.index).trim() },
            { after: text.slice(end, matches[at + 1]?.index ?? text.length).trim() },
          ].find(
            (way: CountedBy) =>
              /\p{L}/u.test('before' in way ? way.before : way.after) && readCount(observation, way, scope) === count,
          );
          const marked = `${text.slice(0, match.index)}[${match[0]}]${text.slice(end)}`;
          if (!counted || found.length >= limit || found.some((item) => item.text === marked)) return;
          const shownAt = typeof node.ref === 'string' ? { frameId: frame.frameId, ref: node.ref } : undefined;
          found.push({ counted, text: marked, count, selector: picked, ...(shownAt ? { at: shownAt } : {}) });
        });
      }
    }
  return found;
}

/**
 * The value of an input: what it holds, else the words it shows. Its name is its label or placeholder ("Chưa có"),
 * never its value.
 */
const valueOf = (input: Node) =>
  pageWords(input.value) ||
  pageWords(input.text) ||
  pageWords((input.children ?? []).map(shown).filter(Boolean).join(' '));

function firstInput(node: Node): Node | undefined {
  if (INPUTS.has(node.role)) return node;
  for (const { node: inner } of walk(node.children ?? [])) if (INPUTS.has(inner.role)) return inner;
  return undefined;
}

/**
 * Each field's value: the first input after the node that shows exactly its label, within the label's parent (a
 * label and its field side by side). A field whose label the page does not show is absent.
 */
export function readForm(observation: BrowserObservation, spec: FormSpec): Record<string, string | undefined> {
  const values: Record<string, string | undefined> = {};
  for (const [field, label] of Object.entries(spec.fields))
    for (const frame of observation.frames) {
      const value = labelValue(frame.tree, label);
      if (value === undefined) continue;
      values[field] = value;
      break;
    }
  return values;
}

/** The value of the first input after the node within `items` that shows exactly `label`, as `readForm` reads it. */
function labelValue(items: AriaNode[], label: string): string | undefined {
  for (const { node, parent } of walk(items)) {
    if (INPUTS.has(node.role) || !same(pageWords(node.name) || pageWords(node.text), label)) continue;
    const siblings = parent ? nodes(parent.children) : nodes(items);
    for (const sibling of siblings.slice(siblings.indexOf(node) + 1)) {
      const input = firstInput(sibling);
      if (input) return valueOf(input);
    }
  }
  return undefined;
}

/** The whole numbers a value shows, in order ("1 người lớn, 2 trẻ em": 1, 2). */
export const numbersIn = (value: string) => [...value.matchAll(/\d+/g)].map((match) => match[0]);
/** Each number of a value with the words it shows up to the next number or separator, one per `numbersIn` number
 * ("1 người lớn, 2 trẻ em": "1 người lớn", "2 trẻ em"). */
export const numberPhrasesIn = (value: string) => [...value.matchAll(/\d+[^\d,;|/]*/g)].map((match) => match[0].trim());

/**
 * Each field's number in a record's detail (`TableRow.detail`): the `at`-th number of the value beside its label
 * there. A field whose label the detail does not show, or whose value has fewer numbers, is absent, unless it is a
 * `zero` field: then it is 0.
 */
export function readDetail(detail: Node, spec: DetailSpec): Record<string, string | undefined> {
  const values: Record<string, string | undefined> = {};
  for (const [field, { label, at }] of Object.entries(spec.fields)) {
    const number = numbersIn(labelValue(detail.children ?? [], label) ?? '')[at - 1];
    if (number !== undefined) values[field] = number;
  }
  for (const field of spec.zero ?? []) values[field] ??= '0';
  return values;
}

/**
 * The labels a page shows beside an input with the input's value, as `readForm` finds them: a node's own words, then
 * the first input among its following siblings. The first of a repeated label is kept, at most `limit`.
 */
export function formLabels(observation: BrowserObservation, limit = 40): Array<{ label: string; value: string }> {
  return labelsIn(
    observation.frames.map((frame) => frame.tree),
    limit,
  );
}

/** The labels a record's detail shows beside an input, with their values, as `readDetail` finds them. */
export function detailLabels(detail: Node, limit = 40): Array<{ label: string; value: string }> {
  return labelsIn([detail.children ?? []], limit);
}

function labelsIn(trees: AriaNode[][], limit: number): Array<{ label: string; value: string }> {
  const found: Array<{ label: string; value: string }> = [];
  const seen = new Set<string>();
  for (const tree of trees)
    for (const { node, parent } of walk(tree)) {
      const label = pageWords(node.name) || pageWords(node.text);
      if (INPUTS.has(node.role) || !label || seen.has(label.toLowerCase())) continue;
      const siblings = parent ? nodes(parent.children) : nodes(tree);
      const input = siblings
        .slice(siblings.indexOf(node) + 1)
        .map(firstInput)
        .find((item) => item !== undefined);
      if (!input) continue;
      seen.add(label.toLowerCase());
      found.push({ label, value: valueOf(input) });
      if (found.length >= limit) return found;
    }
  return found;
}
