import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { officialStoreUrls } from '@repo/shared/config';
const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (value: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = value;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = next;
      },
    ];
  },
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    ['Apple', 'Button', 'Chrome', 'ExternalLink', 'QrCode', 'QrImage', 'Smartphone', 'Text', 'XStack', 'YStack'].map(
      (name) => [name, name],
    ),
  ),
);
vi.mock('@di/ui/desktop.web', () => ({ surfaceStyles: { tableFlat: 'tableFlat' } }));
vi.mock('@di/ui/marketing.web', () => ({ LinkButton: 'LinkButton' }));
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string, ...values: string[]) => key.replace('{0}', values[0] ?? '') }),
}));
import { AppDownloadsPage } from './app-downloads-page';

type Node = { type: unknown; key: string | null; props: { children?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : Array.isArray(value)
      ? value.map(text).join('')
      : value && typeof value === 'object' && 'props' in value
        ? text((value as Node).props.children)
        : '';
const render = () => {
  state.cursor = 0;
  return nodes(AppDownloadsPage());
};
const rows = () => render().filter((node) => node.key !== null);
const qrButton = (label: string) =>
  render().find((node) => node.type === 'Button' && node.props['aria-label'] === label)!;
beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  vi.stubGlobal('React', React);
});
afterEach(() => vi.unstubAllGlobals());

it('lists the three apps with the official store links, opened in a new tab without the opener', () => {
  expect(rows().map((row) => row.key)).toEqual(['EXTENSION', 'ANDROID', 'IOS']);
  const found = rows().map((row) => {
    const link = nodes(row).find((node) => node.type === 'LinkButton')!;
    return [row.key, text(row).includes(text(link)), link.props.href, link.props.target, link.props.rel];
  });
  expect(found).toEqual([
    ['EXTENSION', true, officialStoreUrls.EXTENSION, '_blank', 'noopener noreferrer'],
    ['ANDROID', true, officialStoreUrls.ANDROID, '_blank', 'noopener noreferrer'],
    ['IOS', true, officialStoreUrls.IOS, '_blank', 'noopener noreferrer'],
  ]);
  expect(rows().map((row) => nodes(row).filter((node) => node.type === 'LinkButton').length)).toEqual([1, 1, 1]);
});

it('names each app, who it is for and its store', () => {
  expect(
    rows().map((row) => {
      const texts = nodes(row)
        .filter((node) => node.type === 'Text')
        .map(text);
      const link = nodes(row).find((node) => node.type === 'LinkButton')!;
      return [...texts, text(link)];
    }),
  ).toEqual([
    ['Chrome Extension', 'Cho lễ tân · check-in, trả phòng, nhiệm vụ', 'Chrome Web Store'],
    ['Android', 'Cho buồng phòng, kỹ thuật, quản lý', 'Google Play'],
    ['iOS', 'Cho nhân viên dùng iPhone', 'App Store'],
  ]);
});

it('gives only the phone stores a labelled QR button, which shows that store QR and closes again', () => {
  expect(
    rows().map((row) => nodes(row).filter((node) => node.type === 'Button' && node.props['aria-label']).length),
  ).toEqual([0, 1, 1]);
  expect(render().some((node) => node.type === 'ContentDialog')).toBe(false);

  (qrButton('Mã QR Google Play').props.onPress as () => void)();
  const dialog = render().find((node) => node.type === 'ContentDialog')!;
  expect(dialog.props.title).toBe('Mã QR Google Play');
  expect(nodes(dialog).find((node) => node.type === 'QrImage')!.props.value).toBe(officialStoreUrls.ANDROID);

  (dialog.props.onClose as () => void)();
  expect(render().some((node) => node.type === 'ContentDialog')).toBe(false);

  (qrButton('Mã QR App Store').props.onPress as () => void)();
  expect(
    nodes(render().find((node) => node.type === 'ContentDialog')).find((n) => n.type === 'QrImage')!.props.value,
  ).toBe(officialStoreUrls.IOS);
});
