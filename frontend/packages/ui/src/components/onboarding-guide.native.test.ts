import { beforeEach, expect, it, vi } from 'vitest';

interface Slot {
  value?: unknown;
  current?: unknown;
  deps?: readonly unknown[];
  ran?: boolean;
  cleanup?: unknown;
}
const runtime = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as Slot[],
  pending: [] as (() => void)[],
  reduceMotion: false,
  completeFade: true,
  fadeDone: undefined as ((result: { finished: boolean }) => void) | undefined,
  values: [] as { setValue: (value: number) => void }[],
  timings: [] as { toValue: number; duration: number; useNativeDriver: boolean }[],
  settle: vi.fn(),
  changed: (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined) =>
    !a || !b || a.length !== b.length || a.some((value, index) => !Object.is(value, b[index])),
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const slot = (runtime.slots[runtime.cursor++] ??= {
      value: typeof initial === 'function' ? (initial as () => unknown)() : initial,
    });
    return [
      slot.value,
      (next: unknown) => {
        slot.value = typeof next === 'function' ? (next as (previous: unknown) => unknown)(slot.value) : next;
      },
    ];
  },
  useRef: (initial: unknown) => (runtime.slots[runtime.cursor++] ??= { current: initial }),
  useMemo: (factory: () => unknown, deps: readonly unknown[]) => {
    const slot = (runtime.slots[runtime.cursor++] ??= {});
    if (!slot.ran || runtime.changed(slot.deps, deps)) {
      slot.value = factory();
      slot.deps = deps;
      slot.ran = true;
    }
    return slot.value;
  },
  useEffect: (effect: () => unknown, deps?: readonly unknown[]) => {
    const slot = (runtime.slots[runtime.cursor++] ??= {});
    if (slot.ran && !runtime.changed(slot.deps, deps)) return;
    runtime.pending.push(() => {
      if (typeof slot.cleanup === 'function') slot.cleanup();
      slot.cleanup = effect();
      slot.deps = deps;
      slot.ran = true;
    });
  },
}));
vi.mock('react-native', () => ({
  Modal: 'Modal',
  View: 'View',
  AccessibilityInfo: {
    isReduceMotionEnabled: () => Promise.resolve(runtime.reduceMotion),
    addEventListener: () => ({ remove: vi.fn() }),
  },
  Animated: {
    View: 'AnimatedView',
    Value: class {
      constructor() {
        runtime.values.push(this);
      }
      setValue = vi.fn();
    },
    timing: (_value: unknown, config: { toValue: number; duration: number; useNativeDriver: boolean }) => {
      runtime.timings.push(config);
      return {
        start: (done: (result: { finished: boolean }) => void) => {
          runtime.fadeDone = done;
          if (runtime.completeFade) done({ finished: true });
        },
        stop: vi.fn(),
      };
    },
  },
  useWindowDimensions: () => ({ width: 393, height: 851 }),
}));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Defs: 'Defs', Mask: 'Mask', Rect: 'Rect' }));
vi.mock('tamagui', () => ({ YStack: 'YStack', useTheme: () => ({ primary: { val: '#0a6' } }) }));
vi.mock('./onboarding-content', () => ({ OnboardingContent: 'OnboardingContent' }));
vi.mock('./onboarding-context', () => {
  // Stable between renders, as the registry of the real provider is.
  const targets = new Map([
    ['mobile:shift-control', {}],
    ['mobile:home', {}],
  ]);
  const reveal = () => false;
  return { useOnboardingTargets: () => targets, useOnboardingReveal: () => reveal };
});
vi.mock('./onboarding-target', () => ({ settleGuideTarget: runtime.settle }));
import { OnboardingGuide } from './onboarding-guide.native';
import type { GuideBox, OnboardingGuideProps } from './onboarding-types';

interface Node {
  type: unknown;
  props: Record<string, unknown> & { children?: unknown };
}
const nodes = (tree: unknown): Node[] => {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (typeof tree !== 'object' || tree === null) return [];
  const node = tree as Node;
  return [node, ...nodes(node.props.children)];
};
const find = (tree: unknown, type: string, has?: string) =>
  nodes(tree).find((node) => node.type === type && (has === undefined || has in node.props))!;
const event = (layout: { y?: number; width?: number; height: number }) => ({
  nativeEvent: { layout: { x: 0, y: 0, width: 393, ...layout } },
});

const steps = [
  { id: 'shift', title: 'Ca', description: 'Ca làm việc', targetId: 'mobile:shift-control' },
  { id: 'home', title: 'Trang chủ', description: 'Trang chủ', targetId: 'mobile:home' },
];
const props = (position: number | null): OnboardingGuideProps => ({
  position,
  steps,
  onNext: vi.fn(),
  onBack: vi.fn(),
  onSkip: vi.fn(),
  onComplete: vi.fn(),
});
/** One render, then the effects it scheduled, as the host would commit it. */
const render = (p: OnboardingGuideProps) => {
  runtime.cursor = 0;
  runtime.pending = [];
  const tree = OnboardingGuide(p);
  for (const effect of runtime.pending) effect();
  return tree;
};
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
/** The box the pipeline settles on for a target, by the id of the step's target. */
const boxes: Record<string, GuideBox | null> = {};
/** Mounts the guide on a 393 x 851 phone (status bar 28, gesture bar 16, card 180 high) until it is placed and shown. */
async function show(position: number) {
  const first = render(props(position));
  (find(first, 'YStack', 'onLayout').props.onLayout as (e: unknown) => void)(event({ height: 851 }));
  (find(first, 'View', 'onLayout').props.onLayout as (e: unknown) => void)(event({ y: 28, height: 807 }));
  (find(first, 'AnimatedView', 'onLayout').props.onLayout as (e: unknown) => void)(event({ height: 180 }));
  // Laid out: the target is measured; once it answers the card has its place, and one more render shows it.
  render(props(position));
  await flush();
  render(props(position));
  render(props(position));
  return render(props(position));
}
const slotOf = (tree: unknown) =>
  (find(tree, 'View', 'onLayout').props.style as { justifyContent: string }).justifyContent;
const cardStyle = (tree: unknown) => find(tree, 'AnimatedView').props.style as { opacity: unknown; maxHeight: number };

beforeEach(() => {
  runtime.slots = [];
  runtime.values = [];
  runtime.timings = [];
  runtime.reduceMotion = false;
  runtime.completeFade = true;
  runtime.fadeDone = undefined;
  runtime.settle.mockReset();
  runtime.settle.mockImplementation(async () => boxes.next ?? null);
  boxes.next = null;
});

it('renders the compact card at most a third of the screen high, hidden until it is placed', () => {
  const tree = render(props(0));
  expect(cardStyle(tree)).toEqual({ opacity: 0, maxHeight: 283, overflow: 'hidden' });
  const content = find(tree, 'OnboardingContent');
  expect(content.props).toMatchObject({ compact: true, maxHeight: 283, position: 0, count: 2 });
});

it('puts the card at the bottom for a target in the upper half and highlights it', async () => {
  boxes.next = { x: 20, y: 150, width: 353, height: 120 };
  const tree = await show(0);
  expect(slotOf(tree)).toBe('flex-end');
  const hole = nodes(tree).filter((node) => node.type === 'Rect' && node.props.fill === 'black');
  expect(hole.map((rect) => rect.props)).toEqual([expect.objectContaining({ x: 16, y: 146, width: 361, height: 128 })]);
  // The pipeline was given the real viewport: the bars come from the layout, not from a hook.
  expect(runtime.settle.mock.calls[0]![1]).toEqual({ width: 393, height: 851, top: 28, bottom: 16 });
  expect(runtime.settle.mock.calls[0]![2]).toBe(283);
});

it('puts the card at the top for a target in the lower half, such as the bottom navigation', async () => {
  boxes.next = { x: 0, y: 787, width: 79, height: 64 };
  const tree = await show(1);
  expect(slotOf(tree)).toBe('flex-start');
  expect(nodes(tree).filter((node) => node.type === 'Rect' && node.props.fill === 'black')).toHaveLength(1);
});

it('fades the card in at its place and never moves it, so the card does not jump between steps', async () => {
  boxes.next = { x: 20, y: 150, width: 353, height: 120 };
  let tree = await show(0);
  expect(runtime.timings).toEqual([{ toValue: 1, duration: 180, useNativeDriver: true }]);
  expect(cardStyle(tree).opacity).toBe(runtime.values[0]);
  // Next step: its target lies in the lower half, so the card goes to the top.
  boxes.next = { x: 0, y: 787, width: 79, height: 64 };
  const next = props(1);
  tree = render(next);
  // While the new target is measured the card is hidden where it was: it neither slides nor flashes at the old place.
  expect(cardStyle(tree).opacity).toBe(0);
  await flush();
  const seen: { slot: string; opacity: unknown }[] = [];
  for (let frame = 0; frame < 3; frame++) {
    tree = render(next);
    seen.push({ slot: slotOf(tree), opacity: cardStyle(tree).opacity });
  }
  // In the very first frame at the new place the card is still invisible; it fades in only after that.
  expect(seen[0]).toEqual({ slot: 'flex-start', opacity: 0 });
  expect(seen.at(-1)).toEqual({ slot: 'flex-start', opacity: runtime.values[0] });
  expect(runtime.values[0]!.setValue).toHaveBeenCalledWith(0);
  // The only animation ever started is that opacity fade.
  expect(runtime.timings.every((timing) => timing.toValue === 1 && timing.duration === 180)).toBe(true);
  for (const node of nodes(tree)) {
    expect(JSON.stringify(node.props.style ?? {})).not.toContain('transform');
    expect(JSON.stringify(node.props.style ?? {})).not.toContain('translate');
  }
});

it('shows the card without motion when the system asks to reduce motion', async () => {
  runtime.reduceMotion = true;
  boxes.next = { x: 20, y: 150, width: 353, height: 120 };
  const tree = await show(0);
  expect(runtime.timings).toEqual([]);
  expect(runtime.values[0]!.setValue).toHaveBeenLastCalledWith(1);
  expect(find(tree, 'Modal').props.animationType).toBe('none');
});

it('places the welcome, which has no target, without waiting for a measurement', async () => {
  const tree = await show(-1);
  expect(slotOf(tree)).toBe('flex-end');
  expect(runtime.settle).not.toHaveBeenCalled();
  expect(nodes(tree).filter((node) => node.type === 'Rect' && node.props.fill === 'black')).toHaveLength(0);
  expect(cardStyle(tree).opacity).toBe(runtime.values[0]);
});

it('closes through the pause action when there is one, else through skip', () => {
  const withPause = { ...props(0), onPause: vi.fn() };
  expect(find(render(withPause), 'Modal').props.onRequestClose).toBe(withPause.onPause);
  runtime.slots = [];
  const plain = props(0);
  expect(find(render(plain), 'Modal').props.onRequestClose).toBe(plain.onSkip);
});

it('is not visible without a position', () => {
  expect(find(render(props(null)), 'Modal').props.visible).toBe(false);
});

it('ignores touches before the card is measured and visible', async () => {
  expect(find(render(props(0)), 'AnimatedView').props.pointerEvents).toBe('none');
  boxes.next = { x: 20, y: 150, width: 353, height: 120 };
  const tree = await show(0);
  expect(find(tree, 'AnimatedView').props.pointerEvents).toBe('auto');
  expect(find(render(props(1)), 'AnimatedView').props.pointerEvents).toBe('none');
});

it('caps the card below a tall target after scroll settles in the upper half', async () => {
  boxes.next = { x: 20, y: 300, width: 353, height: 450 };
  const tree = await show(0);
  const card = cardStyle(tree);
  expect(slotOf(tree)).toBe('flex-end');
  expect(851 - 16 - 12 - card.maxHeight).toBeGreaterThanOrEqual(754);
});

it('does not enable touches until the fade finishes', async () => {
  runtime.completeFade = false;
  boxes.next = { x: 20, y: 150, width: 353, height: 120 };
  expect(find(await show(0), 'AnimatedView').props.pointerEvents).toBe('none');
  runtime.fadeDone?.({ finished: true });
  expect(find(render(props(0)), 'AnimatedView').props.pointerEvents).toBe('auto');
});
