vi.mock('@/shared/ui', () => ({ ConsoleDataTable: 'DataTable' }));
import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SubscriptionRequest } from '@repo/entities/subscription';
import { createHttpClient } from '@repo/shared/api';
const state = vi.hoisted(() => ({
  cursor: 0,
  hooks: [] as unknown[],
  requests: [] as unknown[],
}));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = typeof initial === 'function' ? initial() : initial;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = typeof next === 'function' ? next(state.hooks[index]) : next;
      },
    ];
  },
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: () => ({ data: [], isPending: false, isError: false }),
  useInfiniteQuery: () => ({ data: { pages: [{ items: state.requests }] }, isPending: false, isError: false }),
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'Button',
      'Check',
      'DataTable',
      'Field',
      'FormPanel',
      'Input',
      'LoadFailedState',
      'OnboardingAnchor',
      'Search',
      'StatusPill',
      'Tabs',
      'Text',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@di/ui/desktop.web', () => ({
  CardActionsMenu: 'CardActionsMenu',
  SelectField: 'SelectField',
  surfaceStyles: {},
}));
vi.mock('@/widgets/owner-subscription', () => ({ OwnerSubscription: 'OwnerSubscription' }));
vi.mock('@/widgets/subscription-assignments', () => ({ SubscriptionAssignments: 'SubscriptionAssignments' }));
vi.mock('@/widgets/subscription-configurator', () => ({ SubscriptionConfigurator: 'SubscriptionConfigurator' }));
vi.mock('@/widgets/subscription-panel', () => ({ SubscriptionPanel: 'SubscriptionPanel' }));
vi.mock('@/widgets/subscription-plan-editor', () => ({ SubscriptionPlanEditor: 'SubscriptionPlanEditor' }));
vi.mock('@/widgets/subscription-requests', () => ({
  SubscriptionRequestBanner: 'SubscriptionRequestBanner',
  SubscriptionRequests: 'SubscriptionRequests',
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string) => key,
    message: (value: { key: string }) => value.key,
    intl: 'vi-VN',
  }),
}));
import { SubscriptionsPage } from './subscriptions-page';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? typeof (value as Node).type === 'function'
        ? nodes(((value as Node).type as (props: unknown) => unknown)((value as Node).props))
        : [value as Node, ...nodes((value as Node).props.children)]
      : [];
const render = (
  actorType: 'OWNER' | 'AGENCY' | 'ADMIN',
  extra: {
    canSelect?: boolean;
    canReviewRequests?: boolean;
    guideMode?: boolean;
    tab?: string;
    requestId?: string;
    onTabChange?: (tab: string) => void;
  } = {},
) => {
  state.cursor = 0;
  return nodes(
    SubscriptionsPage({
      client: createHttpClient({ baseUrl: 'https://api.test' }),
      sessionScope: 'scope',
      getScope: () => 'scope',
      actorType,
      canManageQr: actorType === 'ADMIN',
      canSelect: true,
      canReviewRequests: true,
      ...extra,
    }),
  );
};
const tabs = (view: Node[]) =>
  (view.find((node) => node.type === 'Tabs')!.props.items as { label: string }[]).map((i) => i.label);
const find = (view: Node[], type: string) => view.find((node) => node.type === type);
const request = (status: SubscriptionRequest['status'], extra: Partial<SubscriptionRequest> = {}) =>
  ({
    id: `${status}-${extra.id ?? ''}`,
    planCode: 'BASE',
    status,
    rejectReason: null,
    ...extra,
  }) as SubscriptionRequest;
const go = (label: string) => {
  const items = find(render('OWNER'), 'Tabs')!.props.items as { value: string; label: string }[];
  (find(render('OWNER'), 'Tabs')!.props.onChange as (value: string) => void)(
    items.find((i) => i.label === label)!.value,
  );
};
beforeEach(() => {
  state.hooks = [];
  state.requests = [];
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('gives the Owner exactly the three plan tabs and keeps the catalog and QR for Admin and Agency', () => {
  expect(tabs(render('OWNER'))).toEqual(['Chọn gói sử dụng', 'Gói thuê bao của tôi', 'Yêu cầu gói']);
  expect(tabs(render('ADMIN', { canSelect: false }))).toEqual([
    'Danh mục gói',
    'QR thanh toán',
    'Khách đang dùng',
    'Yêu cầu gói',
  ]);
  expect(tabs(render('AGENCY'))).toEqual(['Chọn gói sử dụng', 'Danh mục gói', 'QR thanh toán', 'Yêu cầu gói']);
  expect(tabs(render('AGENCY', { canSelect: false, canReviewRequests: false }))).toEqual([
    'Danh mục gói',
    'QR thanh toán',
  ]);
});

it('opens the Owner on choosing a plan, with no banner while there is no request to talk about', () => {
  const view = render('OWNER');
  expect(find(view, 'SubscriptionConfigurator')!.props).toMatchObject({ action: 'request', requestOpen: false });
  expect(find(view, 'SubscriptionRequestBanner')).toBeUndefined();
});

it('shows the waiting banner on choosing and on the plan tab, blocks Chốt gói, and drops it on the requests tab', () => {
  state.requests = [request('PENDING_AGENCY')];
  let view = render('OWNER');
  expect(find(view, 'SubscriptionRequestBanner')!.props.state).toMatchObject({ kind: 'open' });
  expect(find(view, 'SubscriptionConfigurator')!.props.requestOpen).toBe(true);
  go('Gói thuê bao của tôi');
  view = render('OWNER');
  expect(find(view, 'SubscriptionRequestBanner')).toBeDefined();
  expect(find(view, 'OwnerSubscription')).toBeDefined();
  go('Yêu cầu gói');
  view = render('OWNER');
  expect(find(view, 'SubscriptionRequestBanner')).toBeUndefined();
  expect(find(view, 'SubscriptionRequests')!.props.actorType).toBe('OWNER');
});

it('follows the request through StayFlow, then shows the rejection and lets Chốt gói back, until something newer replaces it', () => {
  state.requests = [request('FORWARDED_TO_ADMIN')];
  expect(find(render('OWNER'), 'SubscriptionConfigurator')!.props.requestOpen).toBe(true);
  expect(find(render('OWNER'), 'SubscriptionRequestBanner')!.props.state).toMatchObject({ kind: 'open' });

  state.requests = [request('REJECTED', { rejectReason: 'Wrong property' }), request('CANCELLED', { id: 'older' })];
  let view = render('OWNER');
  expect(find(view, 'SubscriptionRequestBanner')!.props.state).toMatchObject({ kind: 'rejected' });
  expect(find(view, 'SubscriptionConfigurator')!.props.requestOpen).toBe(false);

  state.requests = [request('ACTIVATED', { id: 'newer' }), request('REJECTED', { id: 'older' })];
  view = render('OWNER');
  expect(find(view, 'SubscriptionRequestBanner')).toBeUndefined();
  expect(find(view, 'SubscriptionConfigurator')!.props.requestOpen).toBe(false);

  state.requests = [request('CANCELLED', { id: 'newer' }), request('REJECTED', { id: 'older' })];
  expect(find(render('OWNER'), 'SubscriptionRequestBanner')).toBeUndefined();
});

it('moves between choosing, the plan and the requests from the buttons inside them', () => {
  state.requests = [request('PENDING_AGENCY')];
  (find(render('OWNER'), 'SubscriptionConfigurator')!.props.onViewRequests as () => void)();
  expect(find(render('OWNER'), 'SubscriptionRequests')).toBeDefined();
  go('Gói thuê bao của tôi');
  (find(render('OWNER'), 'OwnerSubscription')!.props.onChangePlan as () => void)();
  expect(find(render('OWNER'), 'SubscriptionConfigurator')).toBeDefined();
  go('Gói thuê bao của tôi');
  (find(render('OWNER'), 'SubscriptionRequestBanner')!.props.onView as () => void)();
  expect(find(render('OWNER'), 'SubscriptionRequests')).toBeDefined();
});

it('lets the tour read the plan tab without mounting the purchase workflow', () => {
  const view = render('OWNER', { guideMode: true });
  expect(find(view, 'SubscriptionConfigurator')).toBeUndefined();
  expect(find(view, 'OwnerSubscription')).toBeDefined();
});

it('words the page subtitle for the open tab and leaves the requests tab to its own sentence', () => {
  const subtitles = () =>
    render('OWNER')
      .filter((node) => node.type === 'Text')
      .flatMap((node) => [node.props.children].flat())
      .filter((child) => typeof child === 'string');
  expect(subtitles()).toEqual(['So sánh gói và xem phạm vi tính năng được cung cấp.']);
  go('Gói thuê bao của tôi');
  expect(subtitles()).toEqual(['Gói đang dùng và hạn mức của các cơ sở thuộc gói.']);
  go('Yêu cầu gói');
  expect(subtitles()).toEqual([]);
});

it('opens a notification target on the requests tab and clears it when showing all requests', () => {
  const onTabChange = vi.fn();
  const view = render('AGENCY', { tab: 'requests', requestId: 'older-request', onTabChange });
  expect(find(view, 'Tabs')!.props.value).toBe('requests');
  expect(find(view, 'SubscriptionRequests')!.props.requestId).toBe('older-request');
  (find(view, 'SubscriptionRequests')!.props.onShowAll as () => void)();
  expect(onTabChange).toHaveBeenCalledWith('requests');
  expect(find(render('AGENCY', { tab: 'requests', canReviewRequests: false }), 'SubscriptionRequests')).toBeUndefined();
});
