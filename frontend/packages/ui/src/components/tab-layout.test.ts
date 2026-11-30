import { expect, it } from 'vitest';
import { tabLayout } from './tab-layout';

it('keeps the natural width of every tab in a strip that scrolls', () => {
  expect(tabLayout(true)).toEqual({ tab: { flexShrink: 0 }, label: undefined });
  expect(tabLayout(true, true)).toEqual({ tab: { flexShrink: 0 }, label: undefined });
});

it('shares the row equally between the tabs of a strip that cannot scroll', () => {
  const { tab } = tabLayout(false);
  // Equal basis plus equal grow and shrink give every tab the same width whatever its label length.
  expect(tab).toEqual({ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 });
});

it('keeps a native label on one line that ellipsizes, never shrinking its font size', () => {
  const { label } = tabLayout(false);
  expect(label).toEqual({ numberOfLines: 1 });
  expect(label).not.toHaveProperty('adjustsFontSizeToFit');
  expect(label).not.toHaveProperty('minimumFontScale');
});

it('gives the tab that shows its name a double share, so the name fits at standard size', () => {
  expect(tabLayout(false, true).tab).toEqual({ flexGrow: 2, flexShrink: 1, flexBasis: 0, minWidth: 0 });
});
