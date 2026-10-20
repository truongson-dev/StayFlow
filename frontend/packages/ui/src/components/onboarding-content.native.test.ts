import { expect, it, vi } from 'vitest';

vi.mock('tamagui', () => ({ XStack: 'XStack', YStack: 'YStack', ScrollView: 'ScrollView' }));
vi.mock('./button', () => ({ Button: 'Button' }));
vi.mock('./typography', () => ({ Text: 'Text' }));
vi.mock('../icons', () => ({ ArrowRight: 'ArrowRight', Compass: 'Compass', X: 'X' }));
vi.mock('../i18n', () => ({
  useUiText:
    () =>
    (key: string, ...args: unknown[]) =>
      args.reduce<string>((text, a, i) => text.replace(`{${i}}`, String(a)), key),
}));
import { OnboardingContent } from './onboarding-content';
import type { OnboardingStep } from './onboarding-types';

interface Node {
  type: unknown;
  props: Record<string, unknown> & { children?: unknown };
}
/** Every element below a tree, parents before children, with the elements on the path to it. */
function walk(tree: unknown, path: Node[] = []): { node: Node; path: Node[] }[] {
  if (Array.isArray(tree)) return tree.flatMap((child) => walk(child, path));
  if (typeof tree !== 'object' || tree === null) return [];
  const node = tree as Node;
  return [{ node, path }, ...walk(node.props.children, [...path, node])];
}
/** Every piece of text below a tree, in order, joined with "|". */
const text = (tree: unknown): string => {
  const strings = (value: unknown): string[] => {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(strings);
    if (typeof value === 'object' && value !== null) return strings((value as Node).props.children);
    return [];
  };
  return strings(tree).join('|');
};

const steps: OnboardingStep[] = [
  {
    id: 'a',
    title: 'Kiểm tra cơ sở làm việc',
    description: 'Kiểm tra tên cơ sở và tài khoản trước khi xử lý công việc.',
    chapter: { id: 'shift', title: 'Chuẩn bị vào ca' },
  },
  {
    id: 'b',
    title: 'Ca làm việc của bạn',
    description: 'Theo dõi thời gian ca tại đây.',
    chapter: { id: 'shift', title: 'Chuẩn bị vào ca' },
  },
  {
    id: 'c',
    title: 'Đón khách bằng QR',
    description: 'Mở mã QR cho khách quét khi nhận phòng.',
    chapter: { id: 'arrival', title: 'Đón khách' },
    example: { rows: [{ label: 'Phòng', value: '305' }], note: 'Ví dụ' },
  },
];
const handlers = {
  onNext: vi.fn(),
  onBack: vi.fn(),
  onSkip: vi.fn(),
  onComplete: vi.fn(),
  onPause: vi.fn(),
  onSelectStep: vi.fn(),
};
const render = (position: number, extra: Record<string, unknown> = {}) =>
  OnboardingContent({
    ...handlers,
    steps,
    count: steps.length,
    position,
    step: steps[position],
    maxHeight: 283,
    compact: true,
    ...extra,
  });

it('is a card capped at the height it was given, which its content shrinks into', () => {
  for (const position of [-1, 0, 2]) {
    const root = render(position) as unknown as Node;
    expect(root.type).toBe('YStack');
    expect(root.props.maxHeight).toBe(283);
    expect(root.props.flexShrink).toBe(1);
  }
});

it('shows a step as counter, title, a body clamped to three lines and the three actions', () => {
  const tree = render(0);
  expect(text(tree)).toBe(
    'Chuẩn bị vào ca · 1 / 2|Kiểm tra cơ sở làm việc|Kiểm tra tên cơ sở và tài khoản trước khi xử lý công việc.|Quay lại|Để sau|Tiếp theo',
  );
  const body = walk(tree).find(({ node }) => node.props.children === steps[0]!.description)!.node;
  expect(body.props.numberOfLines).toBe(3);
  expect(body.props.flexShrink).toBe(1);
  // The body is not in a scroller: it is clamped, so it can not push the actions out of the card.
  expect(walk(tree).some(({ node }) => node.type === 'ScrollView')).toBe(false);
});

it('leaves out the progress bar, the example and the closing hint that only the wide card shows', () => {
  const tree = render(2);
  const nodes = walk(tree).map(({ node }) => node);
  expect(nodes.some((node) => node.props.role === 'progressbar')).toBe(false);
  expect(nodes.some((node) => node.props.testID === 'onboarding-example')).toBe(false);
  expect(text(tree)).not.toContain('Minh họa');
  expect(text(tree)).not.toContain('Xem lại hướng dẫn trong Cài đặt.');
  // The wide card keeps all three, so the web guide is unchanged.
  const wide = render(2, { compact: false });
  const wideNodes = walk(wide).map(({ node }) => node);
  expect(wideNodes.some((node) => node.props.role === 'progressbar')).toBe(true);
  expect(wideNodes.some((node) => node.props.testID === 'onboarding-example')).toBe(true);
  expect(text(wide)).toContain('Xem lại hướng dẫn trong Cài đặt.');
});

it('scrolls the topic list of the chooser inside the card while the actions stay outside the scroller', () => {
  const tree = render(-1);
  const all = walk(tree);
  const scroller = all.find(({ node }) => node.type === 'ScrollView')!;
  expect(scroller.node.props.flexShrink).toBe(1);
  const inside = text(scroller.node);
  expect(inside).toContain('Chuẩn bị vào ca');
  expect(inside).toContain('Đón khách');
  // Title, "Để sau" and "Bắt đầu" are never inside it: they stay in view however long the list is.
  for (const label of ['Làm quen với StayFlow', 'Để sau', 'Bắt đầu']) {
    expect(inside).not.toContain(label);
    expect(text(tree)).toContain(label);
  }
  const inScroller = new Set(walk(scroller.node).map(({ node }) => node));
  const start = all.find(({ node }) => node.type === 'Button' && text(node) === 'Bắt đầu')!;
  expect(inScroller.has(start.node)).toBe(false);
});

it('keeps the resume entry in the scrolling part of the chooser', () => {
  const tree = render(-1, { onResume: vi.fn(), resumePosition: 1 });
  const scroller = walk(tree).find(({ node }) => node.type === 'ScrollView')!;
  expect(text(scroller.node)).toContain('Tiếp tục hướng dẫn');
});
