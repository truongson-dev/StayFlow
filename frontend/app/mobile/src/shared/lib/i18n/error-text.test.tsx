import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { createI18n, I18nProvider } from '@repo/shared/i18n';
import { HotelTimeZoneProvider } from '../hotel-clock';
import { mobileCatalogs, mobileNamespace, useMobileText } from './index';

const expired = new ApiRequestError({
  kind: 'http',
  status: 403,
  code: 'SUBSCRIPTION_EXPIRED',
  message: 'internal',
  params: { expiresAt: '2027-01-01T03:00:00Z' },
});

function ErrorLine() {
  const { errorText } = useMobileText();
  return createElement('p', null, errorText(expired));
}

const render = (timeZone: string | null, locale: 'vi' | 'en' = 'vi') =>
  renderToStaticMarkup(
    createElement(
      I18nProvider,
      { i18n: createI18n({ [mobileNamespace]: mobileCatalogs }, locale) },
      timeZone === null
        ? createElement(ErrorLine)
        : createElement(HotelTimeZoneProvider, { value: timeZone }, createElement(ErrorLine)),
    ),
  );

it('shows when an expired plan locked on the active hotel clock', () => {
  expect(render('Asia/Ho_Chi_Minh')).toContain(
    'Gói StayFlow của cơ sở đã hết hạn lúc 10:00 01/01/2027. Vui lòng liên hệ quản lý khách sạn.',
  );
  expect(render('Asia/Seoul')).toContain('hết hạn lúc 12:00 01/01/2027');
  expect(render('Asia/Ho_Chi_Minh', 'en')).toContain('StayFlow plan expired at 10:00 01/01/2027.');
});

it('leaves the time out outside a hotel instead of using the device clock', () => {
  expect(render(null)).toContain('Gói StayFlow của cơ sở đã hết hạn. Vui lòng liên hệ quản lý khách sạn.');
});
