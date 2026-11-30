/**
 * How the tabs of one strip use its row. A web strip scrolls when it overflows (with arrow buttons), so each tab
 * keeps its natural width. A native strip has no scrolling: its tabs share the row equally and a label too long for
 * its share ellipsizes on its single line instead of wrapping to a second one or running past the edge of the screen.
 * The font size is never shrunk to fit: a tab that needs room for its name (`named`, the selected tab of a strip whose
 * other tabs show only an icon and a count) takes a double share of the row instead.
 */
export function tabLayout(scrolls: boolean, named = false) {
  return scrolls
    ? { tab: { flexShrink: 0 } as const, label: undefined }
    : {
        tab: { flexGrow: named ? 2 : 1, flexShrink: 1, flexBasis: 0, minWidth: 0 } as const,
        label: { numberOfLines: 1 } as const,
      };
}
