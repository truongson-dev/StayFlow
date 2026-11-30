import { beforeEach, expect, it, vi } from 'vitest';

const inset = vi.hoisted(() => ({ value: 0 }));
beforeEach(() => {
  inset.value = 0;
});

vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useMemo: (factory: () => unknown) => factory(),
  useRef: (current: unknown) => ({ current }),
  useContext: () => inset.value,
}));
vi.mock('react-native', () => ({ ScrollView: 'ScrollView', StyleSheet: { flatten: (style: unknown) => style } }));
vi.mock('@di/ui/form-scroll-view.native', () => ({
  FormScrollView: 'SharedFormScrollView',
  FormScrollHost: 'FormScrollHost',
}));
import { FormScrollView } from './form-scroll-view.native';

it('adds scroll clearance so the last row can move above overlapping navigation', () => {
  inset.value = 24;
  const view = FormScrollView({ contentContainerStyle: { paddingBottom: 12 } });
  expect(view.props.children.props.contentContainerStyle).toEqual([{ paddingBottom: 12 }, { paddingBottom: 36 }]);
});

it('does not reserve an extra band in a disabled outer scroll container', () => {
  inset.value = 24;
  const style = { flex: 1 };
  const view = FormScrollView({ scrollEnabled: false, contentContainerStyle: style });
  expect(view.props.children.props.contentContainerStyle).toBe(style);
});

it('preserves scroll layouts outside the overlapping-navigation provider', () => {
  const style = { paddingBottom: 12 };
  expect(FormScrollView({ contentContainerStyle: style }).props.children.props.contentContainerStyle).toBe(style);
});
