import { expect, it, vi } from 'vitest';

vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useMemo: (factory: () => unknown) => factory(),
}));
vi.mock('react-native', () => ({ ScrollView: 'ScrollView' }));
vi.mock('./form-scope', () => ({ setControlRef: vi.fn() }));
import { FormScrollHost } from './form-scroll-view.native';
import type { FormScrollHostValue, ScrollRevealOptions } from './form-scroll-context';

/** A scroll area at 100..800 in the window (700 high) held at `offset`, and a field at window `fieldTop`. */
function reveal(fieldTop: number, options?: ScrollRevealOptions, offset = 0, margin = 0) {
  const scrollTo = vi.fn();
  const scroll = {
    current: {
      getNativeScrollRef: () => ({ measureInWindow: (done: (...area: number[]) => void) => done(0, 100, 393, 700) }),
      scrollTo,
    },
  };
  const field = { measureInWindow: (done: (...box: number[]) => void) => done(0, fieldTop, 353, 120) };
  const provider = FormScrollHost({
    scroll: scroll as never,
    offset: { current: offset },
    margin,
    children: null,
  }) as unknown as { props: { value: FormScrollHostValue } };
  provider.props.value.reveal(field as never, options);
  return scrollTo;
}

it('scrolls a hidden field into the area as the keyboard reveal does, animated', () => {
  // The field is 1100 down the content: it ends at the bottom edge of the 700 high area.
  expect(reveal(1200)).toHaveBeenCalledWith({ y: 520, animated: true });
});

it('jumps without animation when asked', () => {
  expect(reveal(1200, { animated: false })).toHaveBeenCalledWith({ y: 520, animated: false });
});

it('keeps the field above a card drawn over the bottom of the screen', () => {
  // The band ends at 631 although the area ends at 800, so 169 under it are covered: the field then ends at 631.
  expect(reveal(1200, { band: { top: 28, bottom: 631 }, animated: false })).toHaveBeenCalledWith({
    y: 689,
    animated: false,
  });
});

it('moves a field that is on screen but under a card drawn over the top of the screen', () => {
  // The field shows at 150, in the area (100..800) but above the band that starts at 232: it is under the card.
  const band = { top: 232, bottom: 851 };
  expect(reveal(150, { band }, 600)).toHaveBeenCalledWith({ y: 70, animated: true });
  // Without a band the same field is in view and stays.
  expect(reveal(150, undefined, 600)).not.toHaveBeenCalled();
});

it('leaves a field that is already in the band where it is', () => {
  expect(reveal(300, { band: { top: 28, bottom: 631 } })).not.toHaveBeenCalled();
});

it('does nothing for a view that is not there, or a screen without a scroll area', () => {
  const scrollTo = vi.fn();
  const missing = FormScrollHost({
    scroll: { current: null },
    offset: { current: 0 },
    children: null,
  }) as unknown as { props: { value: FormScrollHostValue } };
  missing.props.value.reveal({ measureInWindow: scrollTo } as never, { band: { top: 0, bottom: 10 } });
  missing.props.value.reveal(null);
  expect(scrollTo).not.toHaveBeenCalled();
});
