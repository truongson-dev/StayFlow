import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';

// The detail is rendered by hand: effects run after a render when their dependencies changed since the last one.
const runtime = vi.hoisted(() => ({
  status: 'broadcasted' as string,
  effects: [] as { deps: readonly unknown[]; previous?: readonly unknown[]; run: () => void }[],
  cursor: 0,
  queries: 0,
  report: vi.fn(),
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useCallback: (callback: unknown) => callback,
  useEffect: (run: () => void, deps: readonly unknown[]) => {
    const effect = (runtime.effects[runtime.cursor] ??= { deps, run });
    effect.run = run;
    runtime.cursor += 1;
    if (!effect.previous || effect.previous.some((value, index) => !Object.is(value, deps[index]))) {
      effect.previous = deps;
      run();
    }
  },
}));
vi.mock('@repo/features/see-task-completion', () => ({
  seeTaskCompletionMutationOptions: () => ({ seesCompletion: true }),
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  // The detail query is the first one a render asks for.
  useQuery: () =>
    (runtime.queries++ === 0
      ? { data: { id: 'task', category: 'house-keeping', status: runtime.status } }
      : {}) as object,
  useMutation: (options: { seesCompletion?: boolean }) => (options.seesCompletion ? { mutate: runtime.report } : {}),
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'LoadFailedState',
      'ToastNotice',
      'MobileSubHeader',
      'Button',
      'Card',
      'History',
      'ChevronLeft',
      'ChevronRight',
      'ScrollView',
      'UnderlineChoice',
      'Spinner',
      'Text',
      'Trash2',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@di/ui/progress-steps.web', () => ({ ProgressSteps: 'ProgressSteps' }));
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@/shared/platform', () => ({ useElementSize: () => ({ height: 500 }) }));
vi.mock('@/shared/lib', () => ({
  useGuestText: () => ({ t: (key: string) => key, locale: 'vi' }),
  formatTime: String,
}));
vi.mock('./request-presentation', () => ({ requestProgressSteps: () => [] }));
vi.mock('./request-chat', () => ({ RequestChat: 'RequestChat' }));
vi.mock('./request-history', () => ({ RequestHistory: 'RequestHistory' }));
vi.mock('./attachment-preview', () => ({ AttachmentPreview: 'AttachmentPreview' }));
vi.mock('./request-order-summary', () => ({ RequestOrderSummary: 'RequestOrderSummary' }));
import { RequestDetail } from './request-detail';

const dependencies = {
  client: createHttpClient({ baseUrl: 'https://api.test' }),
  queryClient: new QueryClient(),
  sessionScope: 'guest',
  accommodationId: 'hotel',
  multipart: { build: vi.fn(async () => new FormData()) },
};
const render = (active = true) => {
  runtime.cursor = 0;
  runtime.queries = 0;
  RequestDetail({
    dependencies,
    taskId: 'task',
    reservationId: 'stay',
    onClose: vi.fn(),
    loadAttachment: vi.fn(),
    downloadAttachment: vi.fn(),
    subscribeChannel: vi.fn(),
    active,
  });
};
const mount = () => {
  runtime.effects = [];
};

beforeEach(() => {
  vi.stubGlobal('React', React);
  runtime.status = 'broadcasted';
  runtime.report.mockClear();
  mount();
});
afterEach(() => vi.unstubAllGlobals());

it('reports the sight when the detail opens on a completed request, once however often it renders', () => {
  runtime.status = 'completed';
  render();
  render();
  render();
  expect(runtime.report).toHaveBeenCalledTimes(1);
  expect(runtime.report).toHaveBeenCalledWith('task');
});

it('reports nothing for a request that is not completed', () => {
  for (const status of ['broadcasted', 'claimed', 'force_assigned', 'cancelled_by_guest', 'cancelled_by_reception']) {
    runtime.status = status;
    render();
  }
  expect(runtime.report).not.toHaveBeenCalled();
});

it('reports the sight once when the request completes while the detail stays open', () => {
  render();
  runtime.status = 'claimed';
  render();
  expect(runtime.report).not.toHaveBeenCalled();
  runtime.status = 'completed';
  render();
  render();
  expect(runtime.report).toHaveBeenCalledTimes(1);
});

it('reports again when the detail is opened again, the backend taking the repeat as nothing new', () => {
  runtime.status = 'completed';
  render();
  mount();
  render();
  expect(runtime.report).toHaveBeenCalledTimes(2);
});

it('reports nothing while the detail is kept behind another screen', () => {
  runtime.status = 'completed';
  render(false);
  expect(runtime.report).not.toHaveBeenCalled();
  render(true);
  expect(runtime.report).toHaveBeenCalledTimes(1);
});
