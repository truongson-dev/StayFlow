import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';

// The language store reads extension storage; a server render only needs the default language.
vi.mock('./ui-language', async (original) => ({
  ...(await original<object>()),
  useUiLanguage: () => 'vi',
}));
import { useErrorText } from './error-message';
import { HotelTimeZoneProvider } from './hotel-time-zone';

const expired = new ApiRequestError({
  kind: 'http',
  status: 403,
  code: 'SUBSCRIPTION_EXPIRED',
  message: 'internal',
  params: { expiresAt: '2027-01-01T03:00:00Z' },
});

function ErrorLine() {
  return createElement('p', null, useErrorText()(expired));
}

it('shows when an expired plan locked on the clock of the hotel the shell provides', () => {
  const markup = renderToStaticMarkup(
    createElement(HotelTimeZoneProvider, { value: 'Asia/Ho_Chi_Minh' }, createElement(ErrorLine)),
  );
  expect(markup).toContain('Gói StayFlow của cơ sở đã hết hạn lúc 10:00 01/01/2027. Vui lòng liên hệ quản lý khách sạn.');
});

it('leaves the time out outside a hotel instead of using the device clock', () => {
  expect(renderToStaticMarkup(createElement(ErrorLine))).toContain(
    'Gói StayFlow của cơ sở đã hết hạn. Vui lòng liên hệ quản lý khách sạn.',
  );
});
