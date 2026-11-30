import type { NavigationEvidence } from '@repo/entities/pms-automation';
import { screenRoute, screenSkeleton } from './screen';
import { placesAmong } from './tree';

/** Layout roles that say nothing on their own: without a name, text or state such a node is only a wrapper. */
const WRAPPERS = new Set(['', 'generic', 'none', 'presentation', 'group']);
/** Row keys that locate, style or hide a node; any other key (name, text, value, selected, level…) is evidence
 * unless it is blank. */
const PLACEMENT = new Set(['frameId', 'path', 'ref', 'role', 'cursor', 'ariaHidden']);
const wrapper = (properties: Record<string, unknown>) =>
  WRAPPERS.has(String(properties.role ?? '')) &&
  Object.entries(properties).every(
    ([key, value]) => PLACEMENT.has(key) || (typeof value === 'string' && !value.trim()),
  );

/** Siblings that share a role, pointer and heading level this often are records (room cards, list rows). */
const REPEATED_ITEMS = 3;
/** A repeated sibling whose words are longer than this is a page section, not one record: it stays expanded. */
const ITEM_TEXT_LIMIT = 300;

/** Inputs: what one holds is its text; its name is only its label or placeholder ("Chưa có"). */
const FIELDS = new Set(['textbox', 'combobox', 'searchbox', 'spinbutton']);

type TreeNode = Record<string, unknown> & { children?: unknown[] };
const itemKey = (node: TreeNode) =>
  `${String(node.role ?? '')}|${String(node.cursor ?? '')}|${String(node.level ?? '')}`;
const holds = (node: TreeNode, frameId: number, keep?: { frameId: number; ref: string }): boolean =>
  !!keep &&
  keep.frameId === frameId &&
  (node.ref === keep.ref ||
    (Array.isArray(node.children) &&
      node.children.some((child) => !!child && typeof child === 'object' && holds(child as TreeNode, frameId, keep))));
// Icon-font glyphs (private use characters) and bare punctuation say nothing to a reader.
const words = (value: unknown) =>
  typeof value === 'string' && /[\p{L}\p{N}]/u.test(value) ? value.replace(/\p{Co}/gu, '').trim() : '';
const tokens = (value: string) =>
  new Set(
    value
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [],
  );
/** A record's words in reading order. Inside it a named node speaks for its content (a heading, a link,
 * "0 người lớn, 0 trẻ em") and an input for what it holds, as a reader reads it beside its label; the record itself
 * always shows what it holds. */
function recordText(record: TreeNode) {
  const parts: string[] = [];
  // A label repeated by the element right inside it ("Hôm nay | Hôm nay") is said once.
  const say = (value: string) => value && value !== parts.at(-1) && parts.push(value);
  const own = (node: TreeNode) =>
    FIELDS.has(String(node.role ?? '')) ? words(node.text) || words(node.name) : words(node.name) || words(node.text);
  const visit = (nodes: unknown[]) => {
    for (const item of nodes) {
      if (typeof item === 'string') {
        say(words(item));
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const node = item as TreeNode;
      say(own(node));
      if (!words(node.name) && Array.isArray(node.children)) visit(node.children);
    }
  };
  say(own(record));
  if (Array.isArray(record.children)) visit(record.children);
  return parts.join(' | ');
}

/**
 * One row per node in reading order; path names the nearest ancestors that say something. A record repeated
 * among its siblings (a room card, a list row) becomes ONE row carrying its words joined by " | ", so a budget
 * shows whole records instead of the first few dozen headings of many. The record holding `keep` (the acted
 * element) stays expanded, and a childless sibling whose words a record already shows (its click overlay)
 * adds nothing. A control shown without words (an icon button) states its place among its siblings ("3/4"), as
 * its candidate does (`tree.ts`). `content` holds the record rows.
 */
function structuralRows(evidence: NavigationEvidence, keep?: { frameId: number; ref: string }) {
  const root = JSON.parse(evidence.snapshot ?? evidence.canonical) as {
    frames: Array<{ frameId: number; tree: unknown[] }>;
  };
  const rows: Array<Record<string, unknown>> = [];
  // The rows that carry a whole record: the page's content, ranked with its headings.
  const content = new Set<Record<string, unknown>>();
  const visit = (items: unknown[], frameId: number, path: string[]) => {
    const nodes = items.filter((item): item is TreeNode => !!item && typeof item === 'object');
    const text = new Map(nodes.map((node) => [node, recordText(node)]));
    // Only siblings that hold words count toward a repetition: empty spacers share every layout key.
    const keys = new Map<string, number>();
    for (const node of nodes) if (text.get(node)) keys.set(itemKey(node), (keys.get(itemKey(node)) ?? 0) + 1);
    const records = new Set(
      nodes.filter(
        (node) =>
          (keys.get(itemKey(node)) ?? 0) >= REPEATED_ITEMS &&
          !!node.children?.length &&
          Array.from(text.get(node)!).length <= ITEM_TEXT_LIMIT &&
          !holds(node, frameId, keep),
      ),
    );
    const shown = [...records].map((node) => tokens(text.get(node)!));
    const places = placesAmong(items);
    for (const item of items) {
      if (typeof item === 'string') {
        rows.push({ frameId, path, text: item });
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const { children, ...properties } = item as TreeNode;
      if (records.has(item as TreeNode)) {
        // A record whose content only re-says its own name (a table row, a button) keeps its row as it is.
        const record = text.get(item as TreeNode)!;
        const name = tokens(words(properties.name));
        const says = [...tokens(record)].some((token) => !name.has(token));
        const row = { frameId, path, ...properties, ...(says ? { text: record } : {}) };
        rows.push(row);
        content.add(row);
        continue;
      }
      const own = tokens(text.get(item as TreeNode) ?? '');
      if (
        !children?.length &&
        own.size &&
        !holds(item as TreeNode, frameId, keep) &&
        shown.some((record) => [...own].every((token) => record.has(token)))
      )
        continue;
      const place = places.get(item);
      rows.push({ frameId, path, ...properties, ...(place ? { place } : {}) });
      // A path names the nearest ancestors that say something; wrappers would crowd them out.
      if (Array.isArray(children))
        visit(
          children,
          frameId,
          wrapper(properties) ? path : [...path, `${properties.role ?? ''}:${properties.name ?? ''}`].slice(-3),
        );
    }
  };
  for (const frame of root.frames) visit(frame.tree, frame.frameId, []);
  return { rows, content };
}

/** The page's structure as a screen names it (tabs, headings, columns, repeated groups, an open dialog), read
 * from the evidence's own tree, so a model view gives a masked structure. Bounded: entries that do not fit are
 * counted, never cut. */
export function screenStructure(evidence: NavigationEvidence, maxChars: number) {
  const skeleton = screenSkeleton(
    (JSON.parse(evidence.snapshot ?? evidence.canonical) as { frames: Parameters<typeof screenSkeleton>[0] }).frames,
  );
  const entries: string[] = [];
  let used = 0;
  for (const entry of skeleton) {
    const size = JSON.stringify(entry).length + 1;
    if (used + size > maxChars) continue;
    entries.push(entry);
    used += size;
  }
  return entries.length < skeleton.length ? { entries, omitted: skeleton.length - entries.length } : { entries };
}

/** The lines on each side of an option's own line that a question's evidence keeps with it. */
const ANCHOR_LINES = 3;

/** A bounded, structural view for the model. The complete masked tree is still
 * hashed and checked at the API boundary; omitted model evidence is explicit. `anchors`: the nodes that show a
 * question's options; each one's line and its nearest neighbours (what a number or control is said beside) are
 * kept first, nearest first across all options, within half the budget, so the rest of the screen keeps the other
 * half. */
export function screenEvidence(
  evidence: NavigationEvidence,
  maxChars: number,
  focus?: { frameId: number; ref: string },
  query?: string,
  previous?: NavigationEvidence,
  anchors: ReadonlyArray<{ frameId: number; ref: string }> = [],
) {
  const at = (row: Record<string, unknown>, node: { frameId: number; ref: string }) =>
    row.frameId === node.frameId && row.ref === node.ref;
  // Wrappers carry no evidence: listing them would spend the budget before the content they hold (a room grid
  // behind a few dozen layout layers). The acted element and an option's node stay even when they are unlabelled
  // wrappers.
  const { rows: all, content } = structuralRows(evidence, focus);
  const rows = all.filter(
    (row) => !wrapper(row) || (focus && at(row, focus)) || anchors.some((anchor) => at(row, anchor)),
  );
  const anchored = new Set<number>();
  let anchorRoom = Math.floor(maxChars / 2);
  const lines = anchors
    .map((anchor) => ({ anchor, line: rows.findIndex((row) => at(row, anchor)) }))
    .filter(({ line }) => line >= 0);
  // Nearest first across every option: each option's own line before any option's neighbours, so options the page
  // shows first never crowd out a later one's line (live, the header's icon buttons left out the pager below the table).
  for (let distance = 0; distance <= ANCHOR_LINES; distance++)
    for (const { anchor, line } of lines)
      for (const index of distance ? [line - distance, line + distance] : [line]) {
        const row = rows[index];
        if (!row || anchored.has(index) || row.frameId !== anchor.frameId) continue;
        const size = JSON.stringify({ row, index }).length;
        if (size > anchorRoom) continue;
        anchored.add(index);
        anchorRoom -= size;
      }
  const prior =
    previous &&
    new Map(
      structuralRows(previous, focus)
        .rows.filter((row) => row.ref)
        .map((row) => [`${row.frameId}:${row.ref}`, JSON.stringify(row)]),
    );
  const changed = (row: Record<string, unknown>) =>
    Boolean(prior && row.ref && prior.get(`${row.frameId}:${row.ref}`) !== JSON.stringify(row));
  const focusIndex = focus ? rows.findIndex((row) => at(row, focus)) : -1;
  const focusIsRow = focusIndex >= 0 && rows[focusIndex]?.role === 'row';
  const terms = new Set(
    (
      query
        ?.normalize('NFC')
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? []
    ).filter((term) => term.length >= 3),
  );
  const relevance = (row: Record<string, unknown>) => {
    const words = new Set(
      `${row.name ?? ''} ${row.text ?? ''}`
        .normalize('NFC')
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? [],
    );
    return [...terms].filter((term) => words.has(term)).length;
  };
  const priority = (row: Record<string, unknown>, index: number) =>
    changed(row)
      ? -2
      : anchored.has(index) ||
          (focusIndex >= 0 && row.frameId === focus?.frameId && Math.abs(index - focusIndex) <= (focusIsRow ? 12 : 4))
        ? -1
        : row.role === 'dialog' || row.role === 'alert' || (focusIsRow && row.role === 'columnheader')
          ? 0
          : row.selected === true || relevance(row) > 0
            ? 1
            : row.role === 'heading' || row.role === 'navigation' || row.role === 'main' || content.has(row)
              ? 2
              : 3;
  const ordered = rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        priority(a.row, a.index) - priority(b.row, b.index) || relevance(b.row) - relevance(a.row) || a.index - b.index,
    );
  const selected: typeof ordered = [];
  let used = 0;
  for (const item of ordered) {
    const size = JSON.stringify(item).length;
    if (used + size <= maxChars) {
      selected.push(item);
      used += size;
    }
  }
  return {
    state: evidence.state,
    total: rows.length,
    omitted: rows.length - selected.length,
    rows: selected.sort((a, b) => a.index - b.index),
  };
}

/** Roles a reader takes for a control even when the page sets no pointer cursor. */
const CONTROL_ROLES = new Set(['link', 'button', 'tab', 'menuitem']);
/** The controls a view shows outside its records, each as its words and where it sits (`path`), so a sub-tab
 * named like a navigation item ("Phòng" under "Hạng phòng & Phòng") stays apart from it. Records and anything
 * inside a table row are data, not controls. */
function viewControls(evidence: NavigationEvidence) {
  const { rows, content } = structuralRows(evidence);
  const controls = new Map<string, string>();
  for (const row of rows) {
    const label = words(row.name) || words(row.text);
    const path = Array.isArray(row.path) ? (row.path as string[]) : [];
    if (!label || content.has(row) || row.role === 'row' || path.some((step) => step.startsWith('row:'))) continue;
    if (row.cursor !== 'pointer' && !CONTROL_ROLES.has(String(row.role ?? ''))) continue;
    controls.set(JSON.stringify([row.frameId, row.role ?? '', label.toLowerCase(), path]), label.toLowerCase());
  }
  return controls;
}

/** What an action changed, read from two masked views: the route, the screen structure entries (tabs,
 * headings, columns, dialogs, held menus) that appeared or went away, and the controls it revealed (a sub-tab
 * bar, a held menu's items) by their words. Bounded like the structure; what does not fit is counted. */
export function screenChange(before: NavigationEvidence, after: NavigationEvidence, maxChars: number) {
  const view = (evidence: NavigationEvidence) =>
    JSON.parse(evidence.snapshot ?? evidence.canonical) as { frames: Parameters<typeof screenSkeleton>[0] };
  const top = (frames: Parameters<typeof screenSkeleton>[0]) => frames.find((frame) => frame.frameId === 0)?.url ?? '';
  const left = view(before).frames,
    right = view(after).frames;
  const from = screenRoute(top(left)),
    to = screenRoute(top(right));
  const was = new Set(screenSkeleton(left)),
    is = new Set(screenSkeleton(right));
  const entries = [
    ...[...is].filter((entry) => !was.has(entry)).map((entry) => `+${entry}`),
    ...[...was].filter((entry) => !is.has(entry)).map((entry) => `-${entry}`),
  ];
  const known = viewControls(before);
  const revealed = [
    ...new Set([...viewControls(after)].filter(([key]) => !known.has(key)).map(([, label]) => `+${label}`)),
  ];
  let used = 0;
  const fit = (items: string[]) =>
    items.filter((item) => {
      const size = JSON.stringify(item).length + 1;
      if (used + size > maxChars) return false;
      used += size;
      return true;
    });
  const kept = fit(entries);
  const controls = fit(revealed);
  const omitted = entries.length - kept.length + revealed.length - controls.length;
  return {
    route: from === to ? 'unchanged' : `${from} -> ${to}`,
    structure: kept.length ? kept : 'unchanged',
    ...(controls.length ? { controls } : {}),
    ...(omitted ? { omitted } : {}),
  };
}
