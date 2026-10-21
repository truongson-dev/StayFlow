import type { AriaNode } from '@repo/shared/platform';
import type { EvidenceCandidate } from '@repo/entities/pms-automation';

/** Roles of a control a page can show without a name or text: an icon button or link. */
const PLACED_ROLES = new Set(['button', 'link', 'tab', 'menuitem', 'treeitem', 'option']);

/** A node of the masked tree, disabled or not: what a candidate states of it, whether it is disabled, and the words
 * its siblings show (`beside`: a pager's page number and "1 - 10 trên tổng số 16 phòng"). */
export type TreeControl = EvidenceCandidate & { disabled: boolean; beside: string[] };

/** Icon-font glyphs (private use characters, "\ue903") show an icon, not words. */
const GLYPHS = /\p{Co}/gu;
/** The masked tree's names and texts are already trimmed, so a blank one is empty once its icon glyphs are left out. */
const blank = (value: unknown) => typeof value !== 'string' || value.replace(GLYPHS, '') === '';
/** The words a node shows of its own (its name, else its text), without icon glyphs; a string child is its text. */
const shown = (node: AriaNode) => {
  const value = typeof node === 'string' ? node : !blank(node.name) ? node.name : node.text;
  return typeof value === 'string' ? value.replace(GLYPHS, '').trim() : '';
};
/** A shown control without a name or text: a node of the masked tree, which is parsed JSON. */
const placed = (node: unknown): node is Exclude<AriaNode, string> =>
  typeof node === 'object' &&
  node !== null &&
  'role' in node &&
  typeof node.role === 'string' &&
  PLACED_ROLES.has(node.role) &&
  (!('name' in node) || blank(node.name)) &&
  (!('text' in node) || blank(node.text)) &&
  !('ariaHidden' in node && node.ariaHidden === true);

/**
 * The place of each control among `nodes` (siblings) shown without a name or text, among those of its role ("3/4"),
 * disabled ones counted. The candidates (`treeControls`) and the model's screen evidence (`evidence.ts`) state the
 * same place, so a question offering an icon button by its place finds it on the screen it shows.
 */
export function placesAmong(nodes: readonly unknown[]): Map<object, string> {
  const siblings = nodes.filter(placed);
  return new Map(
    siblings.map((node) => {
      const same = siblings.filter((sibling) => sibling.role === node.role);
      return [node, `${same.indexOf(node) + 1}/${same.length}`];
    }),
  );
}

/**
 * Every shown node of `frames` (masked trees, as in `NavigationEvidence.snapshot`), disabled controls too, as a
 * candidate states it: ancestors are the nearest four, led by the enclosing dialog when it lies deeper (the browser
 * runtime's rule), and a control without a name or text (or with icon glyphs only, as KiotViet's pager) has its
 * `place` among its siblings of that kind ("3/4"), disabled ones counted, so a pager keeps its places whichever of its
 * buttons a page disables. NavigationWebMapper reads the same from the snapshot; change both together. `beside` is
 * only this side's: what a learning question shows of a control (`recipe/learn.ts`).
 */
export function treeControls(frames: ReadonlyArray<{ frameId: number; tree: AriaNode[] }>): TreeControl[] {
  const controls: TreeControl[] = [];
  type Ancestor = { role: string; name: string };
  const visit = (nodes: AriaNode[], frameId: number, ancestors: Ancestor[], dialog: Ancestor | undefined) => {
    const places = placesAmong(nodes);
    for (const node of nodes) {
      if (typeof node !== 'object' || node === null) continue;
      if (node.ariaHidden !== true) {
        const place = places.get(node);
        controls.push({
          frameId,
          ref: typeof node.ref === 'string' ? node.ref : '',
          role: node.role,
          name: typeof node.name === 'string' ? node.name : '',
          text: typeof node.text === 'string' ? node.text : '',
          ancestors: dialog && !ancestors.includes(dialog) ? [dialog, ...ancestors] : ancestors,
          ...(place ? { place } : {}),
          disabled: node.disabled === true,
          beside: nodes
            .flatMap((sibling) =>
              sibling === node || (typeof sibling === 'object' && sibling?.ariaHidden === true) ? [] : [shown(sibling)],
            )
            .filter(Boolean),
        });
      }
      if (Array.isArray(node.children)) {
        const ancestor = { role: node.role, name: typeof node.name === 'string' ? node.name : '' };
        const enclosing = node.role === 'dialog' || node.role === 'alertdialog' ? ancestor : dialog;
        visit(node.children, frameId, [...ancestors, ancestor].slice(-4), enclosing);
      }
    }
  };
  for (const frame of frames) visit(frame.tree, frame.frameId, [], undefined);
  return controls;
}
