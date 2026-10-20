import type { NavigationNode, ScreenSignature } from '@repo/entities/pms-automation';

/**
 * Coarse screen identity shared by every run of one accommodation and PMS origin.
 * The fine page hash (fingerprint `state`) changes with timers, counters, support
 * widgets and data; it only guards one approved action. A screen is the route plus
 * the structural skeleton a person would use to name the page. The backend
 * recomputes the same signature from the snapshot (NavigationWebMapper), so any
 * change here must change both sides and SCREEN_VERSION together.
 */
export const SCREEN_VERSION = 'screen-v2';
/** Same route, the same overlay and at least this skeleton overlap locate an unseen screen on a known one. */
export const SCREEN_MATCH_THRESHOLD = 0.8;

const NAME_LIMIT = 120;
const LANDMARKS = new Set(['navigation', 'main', 'complementary', 'form', 'region', 'search']);
// Headings inside these roles label records (rows, list items, options), not the screen.
const RECORDS = new Set(['row', 'cell', 'gridcell', 'listitem', 'option']);
// What a table cell holds is a record's (its tabs and tables, once the record is opened in its table), not the screen's.
const CELLS = new Set(['cell', 'gridcell']);
// Live and promotional regions come and go on the same screen, in a dialog too.
const TRANSIENT = new Set(['alert', 'status', 'banner', 'timer', 'log', 'marquee']);
// A dialog holding none of these is a notice (a browser-permission hint, a toast), not a screen.
const CONTROLS = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'combobox',
  'listbox',
  'checkbox',
  'radio',
  'switch',
  'slider',
  'spinbutton',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'treeitem',
]);
// A heading level used this often in one layer names repeated items (room cards,
// stat tiles, filter boxes), whose labels are data.
const REPEATED_HEADINGS = 3;

/** Words with a letter and no digit: counters, times, dates, money and record codes never name a screen.
 * Defined by Unicode categories only, so NavigationWebMapper computes the same words. */
export function screenText(value: unknown) {
  if (typeof value !== 'string') return '';
  const words = value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/gu, ' ')
    .split(/\p{Z}+/u)
    .filter((word) => word && !/\p{N}/u.test(word) && /\p{L}/u.test(word))
    .join(' ');
  // Code points, not UTF-16 units: a cut never leaves half a surrogate pair.
  return Array.from(words).slice(0, NAME_LIMIT).join('');
}

const routeSegments = (path: string) =>
  path
    .split('/')
    .map((segment) =>
      /\p{N}/u.test(segment.replace(/%[0-9A-Fa-f]{2}/gu, '')) || segment.length > 40 ? ':id' : segment,
    )
    .join('/');

/** Path and hash route; query strings and record identifiers are dropped. */
export function screenRoute(url: string) {
  const scheme = url.indexOf('://');
  if (scheme < 0) return '';
  const afterHost = url.slice(scheme + 3);
  const authority = afterHost.search(/[/?#]/u);
  const rest = authority < 0 ? '' : afterHost.slice(authority);
  const hashAt = rest.indexOf('#');
  const path = (hashAt < 0 ? rest : rest.slice(0, hashAt)).split('?')[0] || '/';
  const hash = hashAt < 0 ? '' : rest.slice(hashAt + 1).split('?')[0]!;
  return routeSegments(path) + (hash ? `#${routeSegments(hash)}` : '');
}

type Layer = { prefix: string; entries: string[]; headings: Array<[number, string]> };
type SnapshotFrame = { frameId: number; url: string; tree: unknown[] };

const children = (node: Record<string, unknown>) => (Array.isArray(node.children) ? (node.children as unknown[]) : []);
const holdsControl = (nodes: unknown[]): boolean =>
  nodes.some((item) => {
    if (!item || typeof item !== 'object') return false;
    const node = item as Record<string, unknown>;
    return CONTROLS.has(String(node.role ?? '')) || holdsControl(children(node));
  });

/** The structural entries a person would use to name the page (see screenSignature). */
export function screenSkeleton(frames: SnapshotFrame[]) {
  const result = new Set<string>();
  for (const frame of frames) {
    const layers: Layer[] = [];
    const visit = (nodes: unknown[], layer: Layer, inRecord: boolean, inCell: boolean) => {
      for (const item of nodes) {
        if (!item || typeof item !== 'object') continue;
        const node = item as Record<string, unknown>;
        const role = String(node.role ?? '');
        // Child frames are observed on their own; opaque cross-origin frames add nothing.
        if (role === 'iframe' || 'unavailable' in node) continue;
        if (TRANSIENT.has(role)) continue;
        const name = screenText(node.name);
        const dialog = role === 'dialog' || role === 'alertdialog';
        if (dialog && !holdsControl(children(node))) continue;
        let next = layer;
        if (dialog) {
          next = { prefix: `${role}>`, entries: [`${role}:${name}`], headings: [] };
          layers.push(next);
        } else if (role === 'heading') {
          // A dialog's headings title the record it opened (the stay's room type), not the screen.
          if (!inRecord && !layer.prefix && name)
            layer.headings.push([Number.isInteger(node.level) ? Number(node.level) : 0, name]);
        } else if (inCell) {
          // A record's own structure: neither its tabs, its table's columns nor its landmarks name the screen.
        } else if (role === 'tab' && name) {
          layer.entries.push(`tab:${name}`);
          if (node.selected === true) layer.entries.push(`selected-tab:${name}`);
        } else if (role === 'columnheader' && name) layer.entries.push(`columnheader:${name}`);
        else if (LANDMARKS.has(role) && name) layer.entries.push(`${role}:${name}`);
        // The control the pointer is held over (an opened hover menu) is part of the
        // screen: the menu's controls exist only while it is held. A record's name is data.
        if (node.hovered === true)
          layer.entries.push(inRecord || RECORDS.has(role) || !name ? `hover:${role}` : `hover:${role}:${name}`);
        if (Array.isArray(node.children))
          visit(node.children, next, inRecord || RECORDS.has(role), inCell || CELLS.has(role));
      }
    };
    const page: Layer = { prefix: '', entries: [], headings: [] };
    layers.push(page);
    visit(frame.tree, page, false, false);
    for (const layer of layers) {
      const levels = new Map<number, string[]>();
      for (const [level, name] of layer.headings) levels.set(level, [...(levels.get(level) ?? []), name]);
      for (const [level, names] of levels) {
        if (names.length < REPEATED_HEADINGS) {
          for (const name of names) layer.entries.push(`heading${level}:${name}`);
          continue;
        }
        // A repeated group (room cards, floor sections) is structure; the words every
        // item shares are its UI label ("tầng"), the rest is record data.
        const words = names.map((name) => new Set(name.split(' ')));
        const shared = [...words[0]!].filter((word) => words.every((item) => item.has(word)));
        layer.entries.push(`headings${level}:${shared.join(' ')}`);
      }
      for (const entry of layer.entries) result.add(layer.prefix + entry);
    }
  }
  return [...result].sort();
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Screen identity of a masked snapshot; frame 0 is the top document that carries the route. */
export async function screenSignature(frames: SnapshotFrame[]): Promise<ScreenSignature> {
  const top = frames.find((frame) => frame.frameId === 0);
  if (!top) throw new Error('NAVIGATION_INVALID_OBSERVATION');
  const route = screenRoute(top.url);
  const parts = screenSkeleton(frames);
  // NUL never occurs in a route or a skeleton entry (control characters are removed).
  return { id: await sha256([SCREEN_VERSION, route, ...parts].join('\u0000')), route, skeleton: parts };
}

/** Open dialogs (their titles) and the held hover: a screen with an overlay is a different node than its base. */
const overlay = (skeleton: string[]) =>
  skeleton
    .filter((entry) => /^(?:alertdialog|dialog)>(?:alertdialog|dialog):/u.test(entry) || /(?:^|>)hover:/u.test(entry))
    .join('\u0000');

function overlap(left: string[], right: string[]) {
  if (!left.length && !right.length) return 1;
  const known = new Set(left);
  const shared = right.filter((entry) => known.has(entry)).length;
  return shared / (known.size + right.length - shared);
}

/**
 * Where am I: the known screen with this exact identity, else the single best known
 * screen on the same route, with the same overlay, whose skeleton overlaps enough (one
 * added banner or renamed label). Ties and weak overlaps stay unknown rather than guess.
 */
export function locateScreen(screen: ScreenSignature, nodes: Iterable<NavigationNode>): NavigationNode | undefined {
  let best: NavigationNode | undefined;
  let bestScore = 0;
  let tied = false;
  for (const node of nodes) {
    if (node.screen === screen.id) return node;
    if (node.route !== screen.route || overlay(node.skeleton) !== overlay(screen.skeleton)) continue;
    const score = overlap(node.skeleton, screen.skeleton);
    if (score < SCREEN_MATCH_THRESHOLD) continue;
    if (score > bestScore) {
      best = node;
      bestScore = score;
      tied = false;
    } else if (score === bestScore) tied = true;
  }
  return tied ? undefined : best;
}
