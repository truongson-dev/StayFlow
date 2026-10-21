import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  UIProvider,
  OnboardingGuide,
  OnboardingAnchor,
  Button,
  Input,
  Text,
  XStack,
  YStack,
} from '../../packages/ui/src/index';
import { useUserOnboarding } from '../../packages/features/user-onboarding';
import { createHttpClient } from '../../packages/shared/api';
import type { OnboardingPlatform } from '../../packages/entities/session';

const cache = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
/** Failure-only component diagnostics; never imported by application code. */
export const inspectOnboardingFixture = () =>
  cache
    .getQueryCache()
    .getAll()
    .map((query) => ({
      key: query.queryKey,
      status: query.state.status,
      fetchStatus: query.state.fetchStatus,
      data: query.state.data,
      error: query.state.error instanceof Error ? query.state.error.message : null,
    }));
function Fixture() {
  const broadMode = new URLSearchParams(location.search).has('broad-workspace');
  const descendantMode = new URLSearchParams(location.search).has('descendant');
  const chapterMode = broadMode || descendantMode || new URLSearchParams(location.search).has('chapters');
  const [showInput, setShowInput] = useState(false);
  const [chapterPosition, setChapterPosition] = useState<number | null>(-1);
  const [resumePosition, setResumePosition] = useState<number | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const chapters = broadMode
    ? [
        {
          id: 'review-charges',
          targetId: 'broad-workspace',
          chapter: { id: 'checkout', title: 'Trả phòng' },
          title: 'Lễ tân quyết định phí phát sinh',
          description: 'Xem kết quả kiểm phòng trước khi tính phí.',
          example: {
            rows: [
              { label: 'Kết quả kiểm phòng', value: 'Một ly thủy tinh bị nứt' },
              { label: 'Phí phát sinh', value: '50.000 ₫' },
              { label: 'Đã thanh toán', value: '0 ₫' },
              { label: 'Còn phải thu', value: '50.000 ₫' },
            ],
          },
        },
      ]
    : descendantMode
      ? [
          {
            id: 'search',
            targetId: 'workspace',
            targetSelector: 'input[aria-label]',
            title: 'Tìm đúng phòng',
            description: 'Nhập phòng hoặc tên khách ở thanh tìm kiếm.',
          },
          {
            id: 'invalid',
            targetId: 'workspace',
            targetSelector: '[',
            title: 'Danh sách phòng',
            description: 'Vùng lưu trú.',
          },
          {
            id: 'missing',
            targetId: 'workspace',
            targetSelector: '.missing',
            title: 'Tổng quan phòng',
            description: 'Vùng lưu trú.',
          },
        ]
      : [
          {
            id: 'room-overview',
            targetId: 'rooms',
            chapter: { id: 'stay', title: 'Đón khách và lưu trú' },
            title: 'Theo dõi từng phòng',
            description: 'Xem tình trạng phòng trước khi nhận khách.',
          },
          {
            id: 'room-review',
            targetId: 'rooms',
            chapter: { id: 'stay', title: 'Đón khách và lưu trú' },
            title: 'Đọc thông tin lưu trú',
            description: 'Nhận biết phòng, khách đại diện và thời gian ở.',
            example: {
              rows: [
                { label: 'Phòng', value: '101' },
                { label: 'Khách đại diện', value: 'Khách minh họa' },
              ],
              note: 'Ví dụ chỉ để xem, không tạo lưu trú.',
            },
          },
          {
            id: 'shift-review',
            targetId: 'shift',
            chapter: { id: 'work', title: 'Ca làm và công việc' },
            title: 'Theo dõi ca làm',
            description: 'Biết nơi vào ca và xem công việc.',
          },
        ];
  const operation = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (new URLSearchParams(location.search).has('operational-dialog')) operation.current?.showModal();
  }, []);
  const [actor, setActor] = useState('first');
  const [platform, setPlatform] = useState<OnboardingPlatform>('CONSOLE');
  const [writes, setWrites] = useState(0);
  const [hideTarget, setHideTarget] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState(false);
  const current = useRef(actor);
  current.current = actor;
  const [client] = useState(() =>
    createHttpClient({
      baseUrl: 'https://fixture.test',
      fetcher: async (input, init) => {
        const url = new URL(String(input));
        const name = `guide:${current.current}:${url.pathname.split('/').at(-1)}`;
        if (new URLSearchParams(location.search).has('metadata-error')) return new Response('{}', { status: 503 });
        if (init?.method === 'PUT') {
          setWrites((n) => n + 1);
          if (new URLSearchParams(location.search).has('slow-save'))
            await new Promise((resolve) => setTimeout(resolve, 200));
          if (new URLSearchParams(location.search).has('save-error')) {
            return new Response('{}', { status: 503 });
          }
          localStorage.setItem(name, url.searchParams.get('outcome')!);
          return new Response(null, { status: 204 });
        }
        return new Response(JSON.stringify({ seen: localStorage.getItem(name) !== null }), {
          headers: { 'content-type': 'application/json' },
        });
      },
    }),
  );
  const guide = useUserOnboarding({
    client,
    platform,
    sessionScope: actor,
    enabled: !chapterMode,
    getSessionScope: () => current.current,
  });
  return (
    <YStack minHeight="100vh" backgroundColor="$background" padding={12} gap={16}>
      <XStack justifyContent="space-between" gap={12}>
        <Text fontWeight="700">StayFlow · Lưu trú</Text>
        <Button intent="ghost" onPress={chapterMode ? () => setChapterPosition(-1) : () => guide.replay()}>
          Hướng dẫn
        </Button>
      </XStack>
      <dialog ref={operation} aria-label="Công việc đang xử lý">
        <input aria-label="Ghi chú nghiệp vụ" defaultValue="Nội dung chưa lưu" />
        <button onClick={() => operation.current?.close()}>Đóng công việc</button>
      </dialog>
      <Button onPress={() => operation.current?.showModal()}>Mở công việc</Button>
      {broadMode && (
        <OnboardingAnchor id="broad-workspace">
          <YStack height="80vh" backgroundColor="$subtle" data-testid="broad-workspace">
            <Text>Danh sách phòng lưu trú</Text>
          </YStack>
        </OnboardingAnchor>
      )}
      {descendantMode && (
        <OnboardingAnchor id="workspace">
          <YStack data-testid="search-workspace" minHeight={88} padding={12} gap={12}>
            <Text>Danh sách lưu trú</Text>
            {showInput && <Input aria-label="Tìm phòng thật" defaultValue="Phòng 101" />}
          </YStack>
        </OnboardingAnchor>
      )}
      <Button intent="ghost" onPress={() => setShowInput(true)}>
        Hiện ô tìm kiếm
      </Button>
      <Input aria-label="Công việc chưa lưu" defaultValue="Ghi chú đang soạn" />
      {!hideTarget && (
        <OnboardingAnchor key={String(replaceTarget)} id="rooms">
          <Button intent="outline">{replaceTarget ? 'Phòng 102 · Sẵn sàng' : 'Phòng 101 · Đang có khách'}</Button>
        </OnboardingAnchor>
      )}
      <YStack flex={1} minHeight={140} />
      <XStack justifyContent="flex-end">
        <OnboardingAnchor id="shift">
          <Button>Ca làm việc</Button>
        </OnboardingAnchor>
      </XStack>
      <Button intent="ghost" onPress={() => setActor((a) => (a === 'first' ? 'second' : 'first'))}>
        Đổi tài khoản
      </Button>
      <Button
        intent="ghost"
        onPress={() => setPlatform((p) => (p === 'CONSOLE' ? 'EXTENSION' : p === 'EXTENSION' ? 'MOBILE' : 'CONSOLE'))}
      >
        Đổi nền tảng
      </Button>
      <Button intent="ghost" onPress={() => setHideTarget((value) => !value)}>
        Ẩn điểm hướng dẫn
      </Button>
      <Button intent="ghost" onPress={() => setReplaceTarget((value) => !value)}>
        Thay điểm hướng dẫn
      </Button>
      <Text data-testid="writes">{writes}</Text>
      <Text data-testid="actor">{actor}</Text>
      <Text data-testid="guide-events">{JSON.stringify(events)}</Text>
      {guide.saveFailed && <Button onPress={guide.retrySave}>Thử lưu lại</Button>}
      <OnboardingGuide
        position={chapterMode ? chapterPosition : guide.position}
        steps={
          chapterMode
            ? chapters
            : new URLSearchParams(location.search).has('empty-steps')
              ? []
              : [
                  {
                    id: 'rooms',
                    title: 'Theo dõi từng phòng',
                    description: 'Chọn phòng để xem khách đang ở, dịch vụ và trả phòng.',
                  },
                  { id: 'shift', title: 'Ca làm việc', description: 'Vào ca để nhận thông báo và công việc.' },
                ]
        }
        onNext={chapterMode ? () => setChapterPosition((value) => (value === null ? null : value + 1)) : guide.next}
        onBack={
          chapterMode
            ? () => setChapterPosition((value) => (value === null ? null : Math.max(-1, value - 1)))
            : guide.back
        }
        onSkip={
          chapterMode
            ? () => {
                setEvents((value) => [...value, 'skip']);
                setChapterPosition(null);
              }
            : guide.skip
        }
        onComplete={
          chapterMode
            ? () => {
                setEvents((value) => [...value, 'complete']);
                setChapterPosition(null);
              }
            : guide.complete
        }
        {...(chapterMode
          ? {
              onPause: () => {
                setResumePosition(chapterPosition);
                setEvents((value) => [...value, 'pause']);
                setChapterPosition(null);
              },
              onSelectStep: (position: number) => {
                setEvents((value) => [...value, `select:${position}`]);
                setChapterPosition(position);
              },
              onResume: () => {
                setEvents((value) => [...value, 'resume']);
                setChapterPosition(resumePosition);
              },
              resumePosition,
            }
          : {})}
      />
    </YStack>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={cache}>
      <UIProvider>
        <Fixture />
      </UIProvider>
    </QueryClientProvider>
  </StrictMode>,
);
