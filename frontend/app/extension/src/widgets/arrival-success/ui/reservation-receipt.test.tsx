import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '@di/ui';
vi.mock('@/shared/lib', () => ({
  translateIn: (language: string, key: string, ...values: unknown[]) =>
    `${language === 'en' ? '[en] ' : ''}${key.replace('{0}', String(values[0]))}`,
}));
import { ReservationReceipt } from './reservation-receipt';

const credential = {
  reservationId: 'reservation',
  accessToken: 'token',
  guestUrl: 'https://guest.example/#t',
  expiresAt: '2026-11-01T05:00:00Z',
};
const render = (props: Partial<Parameters<typeof ReservationReceipt>[0]> = {}) =>
  renderToStaticMarkup(
    <UIProvider>
      <ReservationReceipt
        credential={credential}
        hotelName="Khách sạn Sông Hàn"
        timeZone="Asia/Ho_Chi_Minh"
        roomLabel="102"
        {...props}
      />
    </UIProvider>,
  );
const content = {
  template: 'bill',
  expiry: true,
  instructions: true,
  greeting: 'Chào mừng quý khách',
  message: '',
  language: 'vi',
} as const;

describe('the printed QR paper', () => {
  it('prints the room, its QR and validity in hotel time, in the order the guest reads them', () => {
    const markup = render({ content, roomTypeName: 'Phòng Đơn', stayCode: 'ST-1' });
    const order = [
      'Khách sạn Sông Hàn',
      'Chào mừng quý khách',
      'PHÒNG 102',
      'Phòng Đơn',
      'Dịch vụ trong tầm tay',
      'Mã QR truy cập dịch vụ lưu trú',
      'Quét mã bằng camera điện thoại',
      'Hiệu lực đến',
      '12:00 01/11/2026',
      'Mã lưu trú · ST-1',
      'Mã dành riêng cho khách phòng 102.',
      'Powered by StayFlow',
    ].map((text) => markup.indexOf(text));
    expect(order.every((position) => position >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('leaves out what the print settings turn off', () => {
    const markup = render({ content: { ...content, expiry: false, instructions: false } });
    expect(markup).not.toContain('Hiệu lực đến');
    expect(markup).not.toContain('Quét mã bằng camera điện thoại');
  });

  it('prints in both languages when asked', () => {
    expect(render({ content: { ...content, language: 'both' } })).toContain('PHÒNG 102 / [en] PHÒNG 102');
  });
});
