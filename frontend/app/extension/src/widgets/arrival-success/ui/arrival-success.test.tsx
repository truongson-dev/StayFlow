import { describe, expect, it, vi } from 'vitest';
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useRef: (value: unknown) => ({ current: value }),
  useLayoutEffect: () => undefined,
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'Badge',
      'Button',
      'Calendar',
      'CompactChatAvatar',
      'Printer',
      'QrImage',
      'SuccessMark',
      'Text',
      'ToastNotice',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialogActions: 'ContentDialogActions' }));
vi.mock('@/shared/platform', () => ({ printElement: vi.fn() }));
vi.mock('@/shared/lib', () => ({
  translateUi: (key: string) => key,
  useUiLanguage: () => undefined,
  formatStayClock: String,
  formatStayDay: String,
  formatStayTime: String,
}));
import { ArrivalSuccess } from './arrival-success';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
const render = (props: { onDone: () => void; onIssued?: () => void }) =>
  nodes(
    ArrivalSuccess({
      dependencies: {} as Parameters<typeof ArrivalSuccess>[0]['dependencies'],
      bookingCode: 'BK-1',
      rooms: [{ reservationId: 'reservation', roomCode: '101', occupants: [] }],
      timeZone: 'Asia/Ho_Chi_Minh',
      busy: false,
      ...props,
    }),
  );

describe('the arrival success screen reports the access QR as handed over', () => {
  it('tells the process before leaving when the desk is done', () => {
    const calls: string[] = [];
    const done = render({ onDone: () => calls.push('done'), onIssued: () => calls.push('issued') }).find(
      (node) => node.type === 'Button',
    )!;
    (done.props.onPress as () => void)();
    expect(calls).toEqual(['issued', 'done']);
  });

  it('gives every receipt the same hand-over for "In mã QR"', () => {
    const onIssued = vi.fn();
    const receipts = render({ onDone: vi.fn(), onIssued }).filter(
      (node) => typeof node.type === 'function' && 'onPrint' in node.props,
    );
    expect(receipts).toHaveLength(1);
    expect(receipts[0]!.props.onPrint).toBe(onIssued);
  });

  it('still leaves when no process listens', () => {
    const onDone = vi.fn();
    (render({ onDone }).find((node) => node.type === 'Button')!.props.onPress as () => void)();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
