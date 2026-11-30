import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { HttpClient } from '@repo/shared/api';

vi.mock('@tanstack/react-query', () => ({
  queryOptions: (options: unknown) => options,
  useQuery: (options: { queryKey: string[] }) => ({
    data: options.queryKey.includes('system-flags')
      ? { stored: true, enabled: true }
      : { stored: true, value: { reminderMinutes: 10, escalationMinutes: 30 } },
    isPending: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useMutation: () => ({
    isPending: false,
    error: null,
    reset: vi.fn(),
    mutateAsync: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock('@di/ui/option-dialog.native', () => ({
  ContentDialog: ({ children }: { children: ReactNode }) => createElement('aside', null, children),
}));
vi.mock('@di/ui', async () => {
  const React = await import('react');
  const box = ({ children, ...props }: { children?: ReactNode }) => React.createElement('div', props, children);
  const text = ({ children, ...props }: { children?: ReactNode }) => React.createElement('span', props, children);
  const button = ({ children, ...props }: { children?: ReactNode }) => React.createElement('button', props, children);
  const Form = Object.assign(box, { Submit: button });
  const Field = ({
    label,
    children,
  }: {
    label: string;
    children: ReactNode | ((control: Record<string, unknown>) => ReactNode);
  }) =>
    React.createElement(
      'label',
      null,
      label,
      typeof children === 'function'
        ? children({ id: label, ref: vi.fn(), invalid: false, describedBy: undefined })
        : children,
    );
  const Switch = Object.assign(
    ({ children, checked, ...props }: { children?: ReactNode; checked?: boolean }) =>
      React.createElement('button', { ...props, 'data-switch': String(checked) }, children),
    { Thumb: () => React.createElement('span') },
  );
  return {
    Button: button,
    Field,
    Form,
    FormSection: ({ title, description, children }: { title: string; description?: string; children: ReactNode }) =>
      React.createElement('section', null, React.createElement('h2', null, title), description, children),
    Input: (props: Record<string, unknown>) => React.createElement('input', props),
    LoadFailedState: box,
    LoadingSkeleton: box,
    Stack: box,
    Switch,
    Text: text,
    ToastNotice: box,
    XStack: box,
    useForm: () => ({ reset: vi.fn() }),
  };
});
vi.mock('../../../shared/lib', () => ({
  useMobileText: () => ({
    t: (key: string, ...values: unknown[]) =>
      values.reduce((copy, value, index) => String(copy).replace(`{${index}}`, String(value)), key),
    message: (value: { key: string }) => value.key,
    errorText: String,
  }),
}));

import { ConfigurationPage } from './configuration-page';

const dependencies = { client: {} as HttpClient, sessionScope: 'scope', accommodationId: 'hotel' };
const rights = { create: true, update: true, delete: true };
const feature = {
  createMutationOptions: {},
  updateMutationOptions: {},
  deleteMutationOptions: { mutationFn: vi.fn() },
  reset: vi.fn(),
};

function render(editable = true) {
  return renderToStaticMarkup(
    <ConfigurationPage
      dependencies={dependencies}
      canReadBusiness
      canReadSystem
      businessFeature={editable ? (feature as never) : undefined}
      systemFeature={editable ? (feature as never) : undefined}
      businessRights={editable ? rights : { create: false, update: false, delete: false }}
      systemRights={editable ? rights : { create: false, update: false, delete: false }}
    />,
  );
}

it('renders the existing hotel configuration as one direct interactive form', () => {
  const html = render();
  expect(html).toContain('Thời gian xử lý yêu cầu');
  expect(html).toContain('Thông báo nhắc việc');
  expect(html).toContain('Nhắc nhận việc sau (phút)');
  expect(html).toContain('Chuyển lễ tân sau (phút)');
  expect(html).toContain('data-switch="true"');
  expect(html).toContain('value="10"');
  expect(html).toContain('value="30"');
  expect(html).toContain('Lưu cấu hình');
  expect(html).not.toContain('Cấu hình nghiệp vụ');
  expect(html).not.toContain('Cấu hình hệ thống');
  expect(html).not.toContain('Thiết lập hiện tại');
  expect(html).not.toContain('Đang dùng cấu hình');
});

it('shows readable values instead of disabled controls without update rights', () => {
  const html = render(false);
  expect(html).not.toContain('data-switch');
  expect(html).not.toContain('<input');
  expect(html).toContain('Bật');
  expect(html).toContain('10 phút');
  expect(html).toContain('30 phút');
  expect(html).not.toContain('Lưu cấu hình');
});

vi.mock('../../../shared/mobile-ui', async () => ({
  ...(await import('@di/ui')),
  FormScrollView: 'FormScrollView',
  ScrollBottomInsetProvider: ({ children }: { children: import('react').ReactNode }) => children,
  mobileSettingsSurface: '$mobileSettingsSurface',
}));
