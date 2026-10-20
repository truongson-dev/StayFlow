import type { NavigationEvidence } from '@repo/entities/pms-automation';

/**
 * Model view privacy (`privacy-v2`). Before any text reaches a model, personal and shop data are
 * removed and everything else stays, so room numbers, room types, floors, statuses, prices and UI
 * words keep reaching the model. What is data is decided by its place on the page:
 *
 * - person fields: grid cells under a guest/customer/staff column header, the value next to such a
 *   label, a text field labelled for a person, and a capitalized name next to a phone, email or ID;
 * - patterns: phones, identity and card numbers, passports and emails anywhere, and the name in
 *   "Nguyễn Văn An - 0912345678";
 * - prose: runs of two or more capitalized words in running text (an activity feed's actor);
 * - shop: URL path segments every path of one host on the page shares (the shop slug), or every
 *   letter segment when a host shows a single path.
 *
 * A person field is removed whole, and its value inside the texts of its record (a row's name).
 * Values of two or more words ("Nguyễn Văn An", also as a link elsewhere) and shop segments are
 * removed wherever they repeat. A one-word value may be spelled like UI text (a guest named
 * "Sạch"), so elsewhere it only goes where a text is exactly that value and no text outside
 * person fields on the page reads the same: the status "Sạch" stays.
 * The server applies the same rules to every model input
 * (pmsautomation/adapter/outbound/ai/NavigationPrivacy.kt); change both together and keep the
 * shared vectors equal.
 */
export const PRIVACY_VERSION = 'privacy-v2';

/** Labels of fields that hold a person or the shop account (Vietnamese PMS and English). */
const DATA_LABELS = new Set([
  'khách hàng',
  'tên khách',
  'tên khách hàng',
  'họ tên',
  'họ và tên',
  'người đặt',
  'người liên hệ',
  'liên hệ',
  'người tạo',
  'người nhận',
  'người thu',
  'người bán',
  'nhân viên',
  'thu ngân',
  'tên gian hàng',
  'guest',
  'guest name',
  'customer',
  'customer name',
  'contact',
  'contact name',
  'full name',
  'booker',
  'staff',
  'cashier',
]);
const CELLS = new Set(['columnheader', 'gridcell', 'cell', 'rowheader']);
const FIELDS = new Set(['textbox', 'combobox', 'searchbox', 'spinbutton']);
/** Controls and options name UI; a label is never one (a menu entry "Khách hàng" labels nothing), nor a table cell. */
const CONTROLS = new Set([
  ...FIELDS,
  'button',
  'link',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'checkbox',
  'radio',
  'switch',
  'treeitem',
  'listbox',
  'slider',
]);
/** String values under these keys are identifiers, enums, the owner's goal or model-written descriptions. */
const KEPT = new Set([
  'role',
  'cursor',
  'kind',
  'action',
  'state',
  'screen',
  'source',
  'target',
  'id',
  'ref',
  'version',
  'outcome',
  'requestId',
  'goal',
  'of',
  'description',
  'targetDescription',
  'recoveryTarget',
]);
const EMAIL = String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}`;
// Vietnamese phones: +84/84/0 and nine digits; identity and card numbers: nine or more digits.
const PHONE = String.raw`(?<![\p{L}\p{N}_+-])(?:\+84|84|0)(?:[ .-]?\d){9}(?![\p{L}\p{N}_-])`;
const NUMBER = String.raw`(?<![\p{L}\p{N}_-])\d(?:[ -]?\d){8,18}(?![\p{L}\p{N}_-])`;
const PASSPORT = String.raw`(?<![\p{L}\p{N}_-])[A-Z]\d{7}(?![\p{L}\p{N}_-])`;
const PII_SOURCE = [EMAIL, PHONE, NUMBER, PASSPORT].join('|');
const PII = new RegExp(PII_SOURCE, 'gu');
const ONLY_PII = new RegExp(`^(?:${PII_SOURCE})$`, 'u');
const EDGE_BEFORE = String.raw`(?<![\p{L}\p{M}\p{N}])`;
const EDGE_AFTER = String.raw`(?![\p{L}\p{M}\p{N}])`;
const CAPITAL = String.raw`\p{Lu}[\p{L}\p{M}]*`;
/** A capitalized name a separator joins to a phone, email or ID, or two or more such words before one. */
const CONTACT = new RegExp(
  `${EDGE_BEFORE}(?:${CAPITAL}(?:[ \\t]+${CAPITAL}){0,5}(?=[ \\t]*[-–|,(][ \\t]*(?:${PII_SOURCE}))` +
    `|${CAPITAL}(?:[ \\t]+${CAPITAL}){1,5}(?=[ \\t]+(?:${PII_SOURCE})))`,
  'gu',
);
const PROPER_SOURCE = `${CAPITAL}(?:[ \\t]+${CAPITAL})+`;
const PROPER = new RegExp(`${EDGE_BEFORE}${PROPER_SOURCE}${EDGE_AFTER}`, 'gu');
const ONLY_PROPER = new RegExp(`^${PROPER_SOURCE}$`, 'u');
const WORD = /[\p{L}\p{M}]+/gu;
const LETTER = /\p{L}/u;
const MASK = '•';

type Json = Record<string, unknown>;
type Frame = { frameId?: unknown; url?: unknown; tree?: unknown };
type Value = { value: string; inside: boolean; exact: boolean };

export type ModelPrivacy = {
  /**
   * Person and shop values, longest first. `inside`: also removed inside longer texts (two or
   * more words, shop segments). `exact` false: UI text reads the same, so a text that is exactly
   * this value stays.
   */
  values: ReadonlyArray<Value>;
};

const nfc = (value: string) => value.normalize('NFC');
const isNode = (value: unknown): value is Json => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const string = (value: unknown) => (typeof value === 'string' ? nfc(value).trim() : '');
const roleOf = (node: Json) => (typeof node.role === 'string' ? node.role : '');
const childrenOf = (node: Json) => (Array.isArray(node.children) ? (node.children as unknown[]) : []);
/** A label's words only: icons (private-use glyphs), colons and required-field stars are not part of it. */
const label = (value: unknown) =>
  string(value)
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();
const isDataLabel = (value: unknown) => DATA_LABELS.has(label(value));
const namesData = (value: unknown) => {
  const padded = ` ${label(value)} `;
  return [...DATA_LABELS].some((term) => padded.includes(` ${term} `));
};
/** What an item shows: a string, else a node's name, else its text. */
const shown = (item: unknown) =>
  typeof item === 'string' ? string(item) : isNode(item) ? string(item.name) || string(item.text) : '';
const isValue = (value: string) => value.length >= 2 && LETTER.test(value);
const isProse = (value: string) => (value.match(WORD) ?? []).length >= 4;
const isLabel = (item: unknown) =>
  typeof item === 'string' ||
  (isNode(item) &&
    !childrenOf(item).length &&
    !CONTROLS.has(roleOf(item)) &&
    !CELLS.has(roleOf(item)) &&
    item.cursor !== 'pointer');
/** The texts of a node that show data; a field's name is its label, only its value is data. */
const dataKeys = (node: Json) => (FIELDS.has(roleOf(node)) ? ['text'] : ['name', 'text']);
/** Longest first, then by UTF-16 code units: the same order on the server, whatever its locale. */
const longestFirst = (a: string, b: string) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0);
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&');
const alternation = (values: Iterable<string>) =>
  new RegExp(`${EDGE_BEFORE}(?:${[...values].sort(longestFirst).map(escape).join('|')})${EDGE_AFTER}`, 'gu');

/**
 * Finds the person fields of one tree. Returns the marked nodes, for every node the values of
 * marked nodes below it (its record), all values found, the texts outside person fields, and
 * the shop segments of its URLs.
 */
function classify(root: unknown) {
  const marked = new WeakSet<Json>();
  const values = new Set<string>();
  const scoped = new WeakMap<Json, Set<string>>();
  const texts = new Set<string>();
  const frames = isNode(root) && Array.isArray(root.frames) ? (root.frames as Frame[]) : [];
  const mark = (item: unknown) => {
    if (!isNode(item) || roleOf(item) === 'button') return;
    marked.add(item);
    childrenOf(item).forEach(mark);
  };
  const scan = (value: string) => {
    for (const match of nfc(value).matchAll(CONTACT)) values.add(match[0]);
  };
  const visit = (items: unknown[], columns: { indexes: number[] }) => {
    const present = items.filter((item) => shown(item) || (isNode(item) && childrenOf(item).length));
    present.forEach((item, index) => {
      // The value next to a person label, and a capitalized name next to a phone, email or ID
      // (a label beside a phone, "Thông tin", is not capitalized as a name).
      const next = present[index + 1];
      if (next !== undefined && isLabel(item) && isDataLabel(shown(item))) {
        if (typeof next === 'string' && isValue(string(next))) values.add(string(next));
        mark(next);
      }
      if (index > 0 && ONLY_PII.test(shown(item)) && ONLY_PROPER.test(shown(present[index - 1])))
        mark(present[index - 1]);
    });
    for (const item of items) {
      if (typeof item === 'string') {
        scan(item);
        if (isProse(item)) for (const match of nfc(item).replace(PII, '#').matchAll(PROPER)) values.add(match[0]);
        continue;
      }
      if (!isNode(item)) continue;
      const role = roleOf(item);
      const cells = childrenOf(item).filter((child): child is Json => isNode(child) && CELLS.has(roleOf(child)));
      // A header row names the columns of the rows after it in the same frame (grids may split
      // header and body into separate tables).
      if (role === 'row' && cells.some((cell) => roleOf(cell) === 'columnheader'))
        columns.indexes = cells.flatMap((cell, index) => (isDataLabel(shown(cell)) ? [index] : []));
      else if (role === 'row') for (const index of columns.indexes) mark(cells[index]);
      if (FIELDS.has(role) && (namesData(item.name) || namesData(item.placeholder))) mark(item);
      for (const key of ['name', 'text']) if (typeof item[key] === 'string') scan(item[key] as string);
      visit(childrenOf(item), columns);
    }
  };
  /** Values of marked nodes in a subtree; records them per node and collects unmarked texts. */
  const collect = (item: unknown): Set<string> => {
    const found = new Set<string>();
    if (typeof item === 'string') {
      if (string(item)) texts.add(string(item));
      return found;
    }
    if (!isNode(item)) return found;
    for (const child of childrenOf(item)) collect(child).forEach((value) => found.add(value));
    if (found.size) scoped.set(item, new Set(found));
    if (marked.has(item)) {
      for (const key of dataKeys(item)) if (isValue(string(item[key]))) found.add(string(item[key]));
    } else {
      for (const key of ['name', 'text']) if (string(item[key])) texts.add(string(item[key]));
    }
    found.forEach((value) => values.add(value));
    return found;
  };
  for (const frame of frames) {
    const tree = Array.isArray(frame.tree) ? frame.tree : [];
    visit(tree, { indexes: [] });
    tree.forEach(collect);
  }
  return { marked, scoped, values, texts, tenant: tenant(frames) };
}

/** URL path segments that name the shop: shared by every path one host shows on the page. */
function tenant(frames: Frame[]) {
  const paths = new Map<string, string[][]>();
  const add = (value: unknown, base: string) => {
    if (typeof value !== 'string' || !value) return;
    let url: URL;
    try {
      url = new URL(value, base || undefined);
    } catch {
      return;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    paths.set(url.host, [
      ...(paths.get(url.host) ?? []),
      url.pathname.split('/').filter((segment) => LETTER.test(segment)),
    ]);
  };
  const visit = (items: unknown[], base: string) => {
    for (const item of items)
      if (isNode(item)) {
        add(item.url, base);
        visit(childrenOf(item), base);
      }
  };
  for (const frame of frames) {
    const base = typeof frame.url === 'string' ? frame.url : '';
    add(base, base);
    visit(Array.isArray(frame.tree) ? frame.tree : [], base);
  }
  const segments = new Set<string>();
  for (const lists of paths.values())
    for (const segment of lists[0] ?? []) if (lists.every((list) => list.includes(segment))) segments.add(segment);
  return segments;
}

/** The person and shop values of the observed pages (source and target of one question). */
export function modelPrivacy(...evidence: Array<NavigationEvidence | undefined>): ModelPrivacy {
  const values = new Set<string>();
  const texts = new Set<string>();
  const shop = new Set<string>();
  for (const item of evidence) {
    if (!item) continue;
    const found = classify(JSON.parse(item.canonical));
    found.values.forEach((value) => values.add(value));
    found.texts.forEach((value) => texts.add(value));
    found.tenant.forEach((segment) => shop.add(nfc(segment)));
  }
  const all = new Map<string, Value>();
  for (const value of values) {
    const inside = (value.match(WORD) ?? []).length >= 2;
    all.set(value, { value, inside, exact: inside || !texts.has(value) });
  }
  for (const value of shop) all.set(value, { value, inside: true, exact: true });
  return {
    values: [...all.values()].sort((a, b) => longestFirst(a.value, b.value)),
  };
}

/** Masks one text: person and shop values, contact names and patterns; `prose` also proper-noun runs. */
export function maskModelText(value: string, privacy: ModelPrivacy, prose = false): string {
  let text = nfc(value);
  if (privacy.values.length) {
    const entries = new Map(privacy.values.map((item) => [item.value, item]));
    const whole = text.trim();
    text = text.replace(alternation(entries.keys()), (match) => {
      const entry = entries.get(match);
      return (match === whole ? entry?.exact : entry?.inside) ? MASK : match;
    });
  }
  text = text.replace(CONTACT, MASK).replace(PII, '#');
  return prose && isProse(text) ? text.replace(PROPER, MASK) : text;
}

type Scope = { privacy: ModelPrivacy; marked: WeakSet<Json>; scoped: WeakMap<Json, Set<string>> };

function maskString(value: string, scope: Scope, record: Set<string> | undefined, prose: boolean) {
  const own = record?.size ? nfc(value).replace(alternation(record), MASK) : value;
  return maskModelText(own, scope.privacy, prose);
}

/** A control's own name or text when it is a person value (a guest link): its ancestors are its record. */
function ownValues(node: Json, privacy: ModelPrivacy) {
  const exact = new Set(privacy.values.filter((item) => item.exact).map((item) => item.value));
  return new Set([string(node.name), string(node.text)].filter((value) => exact.has(value)));
}

function maskNode(node: Json, scope: Scope): Json {
  const person = scope.marked.has(node);
  const data = dataKeys(node);
  const record = scope.scoped.get(node);
  return Object.fromEntries(
    Object.entries(node).map(([key, item]) => {
      // A control described for a model (a choice, the action element) carries its ancestors' names.
      if (key === 'ancestors' && Array.isArray(item)) {
        const own = ownValues(node, scope.privacy);
        return [
          key,
          item.map((ancestor) =>
            isNode(ancestor)
              ? Object.fromEntries(
                  Object.entries(ancestor).map(([name, value]) => [
                    name,
                    typeof value === 'string' && !KEPT.has(name)
                      ? maskString(value, scope, own, false)
                      : mask(value, scope, name),
                  ]),
                )
              : mask(ancestor, scope, key),
          ),
        ];
      }
      if (person && data.includes(key) && typeof item === 'string')
        return [key, isValue(string(item)) ? MASK : maskModelText(item, scope.privacy)];
      if ((key === 'children' || key === 'tree') && Array.isArray(item))
        return [
          key,
          item.map((child) =>
            typeof child === 'string' ? maskString(child, scope, record, true) : mask(child, scope, key),
          ),
        ];
      // A row built from a bare string (no role) carries running text.
      if (typeof item === 'string' && !KEPT.has(key))
        return [key, maskString(item, scope, record, key === 'text' && node.role === undefined)];
      return [key, mask(item, scope, key)];
    }),
  );
}

function mask(value: unknown, scope: Scope, key: string): unknown {
  if (typeof value === 'string') return KEPT.has(key) ? value : maskModelText(value, scope.privacy);
  if (Array.isArray(value)) return value.map((item) => mask(item, scope, key));
  if (isNode(value)) return maskNode(value, scope);
  return value;
}

/**
 * Masks every string in a JSON value except identifiers and descriptions (see KEPT). A page tree
 * (`frames`) is classified itself, so its person fields and their records go whole.
 */
export function maskModelJson(value: unknown, privacy: ModelPrivacy): unknown {
  const { marked, scoped } = classify(value);
  return mask(value, { privacy, marked, scoped }, '');
}

export const maskModelInput = (json: string, privacy: ModelPrivacy) =>
  JSON.stringify(maskModelJson(JSON.parse(json), privacy));
