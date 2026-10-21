/**
 * Web-only document styling: the cursor says what a press does. Anything that answers a press shows `pointer`, once
 * disabled it shows `not-allowed`, so one rule covers every platform control, raw HTML and ARIA role in every app.
 * The `pointer` selectors sit in `:where()` and carry no specificity: a component that states its own cursor (a drag
 * handle, a text field, a card that only reads) wins. A disabled control is the exception and is `!important`: a
 * stylesheet's own `cursor: pointer` on a button must never survive on the disabled one. Text fields keep the browser's
 * `text` cursor.
 */
const pressable = [
  'button',
  'summary',
  'select',
  'a[href]',
  "input:is([type='checkbox'], [type='radio'], [type='button'], [type='submit'], [type='reset'], [type='file'])",
  "label:has(input:is([type='checkbox'], [type='radio']))",
  "[role='button']",
  "[role='tab']",
  "[role='link']",
  "[role='checkbox']",
  "[role='radio']",
  "[role='switch']",
  "[role='menuitem']",
  "[role='menuitemcheckbox']",
  "[role='menuitemradio']",
  "[role='option']",
  "[role='treeitem']",
  "[role='combobox']:not(input)",
].join(',\n  ');

export function CursorStyle() {
  return (
    <style>{`/* Shared web cursor treatment, including portals and dialogs. */
:where(
  ${pressable}
) {
  cursor: pointer;
}
:where(:disabled, [aria-disabled='true']) {
  cursor: not-allowed !important;
}
`}</style>
  );
}
