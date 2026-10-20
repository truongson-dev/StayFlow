import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { YStack, type TamaguiElement } from 'tamagui';
import { useFormScrollHost, type ScrollRevealBand } from './form-scroll-context';

type Registry = {
  nodes: Map<string, unknown>;
  subscribe: (listener: () => void) => () => void;
  snapshot: () => number;
  register: (id: string, node: unknown) => void;
  refresh: () => void;
  /** Gives a target a way to scroll itself into a window band; returns the way to take it back. */
  addScroller: (id: string, scroll: (band: ScrollRevealBand) => void) => () => void;
  /** Asks the scroll owner of a target to bring it into the band; `false` when the target has none. */
  reveal: (id: string, band: ScrollRevealBand) => boolean;
};
const Context = createContext<Registry | null>(null);
export function OnboardingProvider({ children }: { children: ReactNode }) {
  const registry = useMemo(() => {
    const nodes = new Map<string, unknown>();
    const scrollers = new Map<string, (band: ScrollRevealBand) => void>();
    const listeners = new Set<() => void>();
    let revision = 0;
    const refresh = () => {
      revision++;
      listeners.forEach((listener) => listener());
    };
    return {
      nodes,
      refresh,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      snapshot: () => revision,
      addScroller: (id: string, scroll: (band: ScrollRevealBand) => void) => {
        scrollers.set(id, scroll);
        return () => {
          if (scrollers.get(id) === scroll) scrollers.delete(id);
        };
      },
      reveal: (id: string, band: ScrollRevealBand) => {
        const scroll = scrollers.get(id);
        scroll?.(band);
        return scroll !== undefined;
      },
      register: (id: string, node: unknown) => {
        if (nodes.get(id) === node) return;
        if (node) nodes.set(id, node);
        else nodes.delete(id);
        refresh();
      },
    };
  }, []);
  return <Context.Provider value={registry}>{children}</Context.Provider>;
}
export function useOnboardingTargets() {
  const registry = useContext(Context);
  if (!registry) throw new Error('Onboarding requires UIProvider');
  const revision = useSyncExternalStore(registry.subscribe, registry.snapshot, registry.snapshot);
  return useMemo(() => new Map(registry.nodes), [registry, revision]);
}
/** Brings a registered target into a window band by scrolling the screen that holds it, when that screen scrolls. */
export function useOnboardingReveal() {
  const registry = useContext(Context);
  if (!registry) throw new Error('Onboarding requires UIProvider');
  return registry.reveal;
}
/** An explicit measurable target; wrapping preserves flex flow on web and native. */
export function OnboardingAnchor({
  id,
  children,
  flex,
  width,
  minHeight = 0,
}: {
  id: string;
  children: ReactNode;
  flex?: number;
  width?: number | '100%';
  minHeight?: number;
}) {
  const registry = useContext(Context);
  const register = registry?.register;
  const addScroller = registry?.addScroller;
  const node = useRef<TamaguiElement | null>(null);
  const ref = useCallback(
    (element: TamaguiElement | null) => {
      node.current = element;
      register?.(id, element);
    },
    [register, id],
  );
  // The scroll area this target sits in (a screen's `FormScrollView`), if any, is the one that can bring it into view.
  const host = useFormScrollHost();
  useEffect(
    () => (host ? addScroller?.(id, (band) => host.reveal(node.current, { band, animated: false })) : undefined),
    [addScroller, host, id],
  );
  return (
    <YStack
      ref={ref}
      onLayout={registry?.refresh}
      flex={flex}
      width={width}
      minHeight={minHeight}
      minWidth={0}
      collapsable={false}
    >
      {children}
    </YStack>
  );
}
