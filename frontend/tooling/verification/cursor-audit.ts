import type { Page } from 'playwright';

export interface CursorFinding {
  /** What the audit found: the cursor an element shows disagrees with what the element does. */
  problem: 'wrong-cursor' | 'stray-pointer';
  expected: string;
  actual: string;
  element: string;
}

/**
 * Reads the cursor the visible page actually shows. A control must say what a click does: `pointer` for anything that
 * reacts to a press, `not-allowed` once disabled, `text` for a text field. A `pointer` on something that does nothing
 * is just as wrong, so the audit reports it as well. Runs inside the page so it sees the real cascade.
 */
export function auditCursors(page: Page, scope = 'body'): Promise<CursorFinding[]> {
  return page.evaluate((root) => {
    const container = document.querySelector(root);
    if (!container) throw new Error(`Cursor audit scope not found: ${root}`);
    const pressRoles = 'button,tab,link,checkbox,radio,switch,menuitem,menuitemcheckbox,menuitemradio,option,treeitem';
    const nativeControls = 'button,a[href],summary,select,input:not([type=hidden]),textarea,label';
    const textTypes = /^(text|search|email|url|tel|password|number|)$/;
    // The browser draws these segmented fields and picks their cursor itself.
    const nativeFieldTypes = /^(date|time|datetime-local|month|week|color|range)$/;
    const reactPress = (element: Element) => {
      const key = Object.keys(element).find((name) => name.startsWith('__reactProps$'));
      const props = key ? (element as unknown as Record<string, Record<string, unknown>>)[key] : undefined;
      return typeof props?.onClick === 'function';
    };
    const visible = (element: Element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    };
    const disabled = (element: Element) =>
      (element as HTMLButtonElement).disabled === true ||
      element.getAttribute('aria-disabled') === 'true' ||
      element.closest('fieldset:disabled') !== null;
    const describe = (element: Element) => {
      const label = element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 40) ?? '';
      const classes = (element.getAttribute('class') ?? '')
        .split(/\s+/)
        .filter((name) => name && !name.startsWith('_'));
      return `${element.tagName.toLowerCase()}${classes.length ? `.${classes.slice(0, 3).join('.')}` : ''}${element.getAttribute('role') ? `[role=${element.getAttribute('role')}]` : ''} "${label}"`;
    };
    /** A label presses its control: it shows what that control shows, so a label for a text field stays a text label. */
    const labelControl = (element: Element) =>
      element instanceof HTMLLabelElement ? (element.control ?? element.querySelector('input,select,textarea')) : null;
    const expectation = (element: Element): string | null => {
      const tag = element.tagName.toLowerCase();
      const role = element.getAttribute('role');
      if (tag === 'label') {
        // A label presses its control only when that control is a checkbox or radio; a field label just moves focus.
        const control = labelControl(element);
        return control instanceof HTMLInputElement && /^(checkbox|radio)$/.test(control.type)
          ? expectation(control)
          : null;
      }
      if (tag === 'textarea') return disabled(element) ? 'not-allowed' : 'text';
      if (tag === 'input') {
        const type = (element as HTMLInputElement).type;
        if (nativeFieldTypes.test(type)) return null;
        if (type === 'file') return disabled(element) ? 'not-allowed' : 'pointer';
        if (textTypes.test(type)) return disabled(element) ? 'not-allowed' : 'text';
        return disabled(element) ? 'not-allowed' : 'pointer';
      }
      if (
        tag === 'button' ||
        tag === 'summary' ||
        tag === 'select' ||
        (tag === 'a' && element.hasAttribute('href')) ||
        (role && pressRoles.split(',').includes(role)) ||
        (reactPress(element) && tag !== 'dialog' && role !== 'img')
      )
        return disabled(element) ? 'not-allowed' : 'pointer';
      return null;
    };
    const findings: Array<{ problem: string; expected: string; actual: string; element: string }> = [];
    const nodes = [container, ...container.querySelectorAll('*')];
    const pressable = new Set<Element>();
    for (const element of nodes) {
      if (!visible(element) || element.closest('[aria-hidden="true"]')) continue;
      const expected = expectation(element);
      if (expected === null) continue;
      pressable.add(element);
      const style = getComputedStyle(element);
      // `pointer-events: none` hides the element's own cursor: the pointer shows what lies beneath it. A modal layer
      // switches it off for the whole page behind it, which says nothing about the control itself.
      const inert =
        style.pointerEvents === 'none' &&
        element.parentElement !== null &&
        getComputedStyle(element.parentElement).pointerEvents !== 'none';
      const actual = inert ? `${style.cursor} (pointer-events: none)` : style.cursor;
      // A handle that drags or resizes says so with its own cursor; that is deliberate, not a missing pointer.
      if (expected === 'pointer' && /^(grab|grabbing|col-resize|row-resize|ew-resize|ns-resize)$/.test(style.cursor))
        continue;
      if (actual !== expected) findings.push({ problem: 'wrong-cursor', expected, actual, element: describe(element) });
    }
    for (const element of nodes) {
      if (!visible(element) || pressable.has(element) || element.closest('[aria-hidden="true"]')) continue;
      if (
        element.matches(nativeControls) ||
        element.closest(
          pressRoles
            .split(',')
            .map((r) => `[role=${r}]`)
            .join(','),
        )
      )
        continue;
      const parent = element.parentElement;
      const style = getComputedStyle(element);
      if (
        style.cursor === 'pointer' &&
        parent &&
        getComputedStyle(parent).cursor !== 'pointer' &&
        !reactPress(element)
      ) {
        // Cursor is inherited, so only the element that declares it counts. A plain wrapper around pressable
        // children has nothing to press itself.
        const inside = [...pressable].some((p) => element.contains(p));
        if (!inside)
          findings.push({
            problem: 'stray-pointer',
            expected: 'default',
            actual: style.cursor,
            element: describe(element),
          });
      }
    }
    return findings;
  }, scope) as Promise<CursorFinding[]>;
}
