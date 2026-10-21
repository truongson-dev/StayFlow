import { beforeEach, expect, it, vi } from 'vitest';

interface TestRegistry {
  nodes: Map<string, unknown>;
  register: (id: string, node: unknown) => void;
  addScroller: (id: string, scroll: (band: { top: number; bottom: number }) => void) => () => void;
  reveal: (id: string, band: { top: number; bottom: number }) => boolean;
}
const runtime = vi.hoisted(() => ({
  cursor: 0,
  refs: [] as { current: unknown }[],
  effects: [] as (() => unknown)[],
  registry: null as unknown,
  host: null as { reveal: (view: unknown, options?: unknown) => void } | null,
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useMemo: (factory: () => unknown) => factory(),
  useRef: (initial: unknown) => (runtime.refs[runtime.cursor++] ??= { current: initial }),
  useCallback: (callback: unknown) => callback,
  useContext: () => runtime.registry,
  useEffect: (effect: () => unknown) => {
    runtime.effects.push(effect);
  },
}));
vi.mock('tamagui', () => ({ YStack: 'YStack' }));
vi.mock('./form-scroll-context', () => ({ useFormScrollHost: () => runtime.host }));
import { OnboardingAnchor, OnboardingProvider } from './onboarding-context';

const band = { top: 28, bottom: 600 };
const newRegistry = () =>
  (OnboardingProvider({ children: null }) as unknown as { props: { value: TestRegistry } }).props.value;
/** One render of an anchor on a registry: its callback ref receives the element, then its effects run. */
function mountAnchor(registry: TestRegistry, element: unknown) {
  runtime.registry = registry;
  runtime.cursor = 0;
  runtime.effects = [];
  const tree = OnboardingAnchor({ id: 'mobile:shift-control', children: null }) as unknown as {
    props: { ref: (element: unknown) => void };
  };
  tree.props.ref(element);
  return runtime.effects.map((effect) => effect());
}

beforeEach(() => {
  runtime.refs = [];
  runtime.host = null;
});

it('has no way to scroll a target nobody registered one for', () => {
  const registry = newRegistry();
  expect(registry.reveal('mobile:home', band)).toBe(false);
});

it('hands the band to the scroller of a target and says that someone took it', () => {
  const registry = newRegistry();
  const scroll = vi.fn();
  const remove = registry.addScroller('mobile:shift-control', scroll);
  expect(registry.reveal('mobile:shift-control', band)).toBe(true);
  expect(scroll).toHaveBeenCalledWith(band);
  remove();
  expect(registry.reveal('mobile:shift-control', band)).toBe(false);
});

it('does not take a newer scroller away when an older registration is removed late', () => {
  const registry = newRegistry();
  const older = registry.addScroller('mobile:shift-control', vi.fn());
  const newer = vi.fn();
  registry.addScroller('mobile:shift-control', newer);
  older();
  expect(registry.reveal('mobile:shift-control', band)).toBe(true);
  expect(newer).toHaveBeenCalledOnce();
});

it('lets an anchor under a scroll host scroll its own element, without animation', () => {
  const registry = newRegistry();
  const host = { reveal: vi.fn() };
  runtime.host = host;
  const element = { id: 'shift' };
  const [cleanup] = mountAnchor(registry, element);
  expect(registry.nodes.get('mobile:shift-control')).toBe(element);
  expect(registry.reveal('mobile:shift-control', band)).toBe(true);
  expect(host.reveal).toHaveBeenCalledWith(element, { band, animated: false });
  // Unmounting gives the registration back.
  (cleanup as () => void)();
  expect(registry.reveal('mobile:shift-control', band)).toBe(false);
});

it('registers no scroller for an anchor that is not in a scroll host, such as the bottom navigation', () => {
  const registry = newRegistry();
  const [cleanup] = mountAnchor(registry, { id: 'home' });
  expect(cleanup).toBeUndefined();
  expect(registry.nodes.has('mobile:shift-control')).toBe(true);
  expect(registry.reveal('mobile:shift-control', band)).toBe(false);
});
