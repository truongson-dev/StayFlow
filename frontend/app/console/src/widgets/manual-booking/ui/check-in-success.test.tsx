import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '@di/ui';
import type { CheckInResult } from '@repo/entities/booking';

type ReactQuery = typeof import('@tanstack/react-query');

const state = vi.hoisted(() => ({
  hotel: { data: { name: 'Khách sạn Sông Hàn' } } as { data?: { name: string }; isError?: boolean },
  qr: {} as { data?: { guestUrl: string; expiresAt: string }; isError?: boolean; mutate?: () => void },
}));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<ReactQuery>()),
  useQuery: () => state.hotel,
  useMutation: () => ({ mutate: vi.fn(), ...state.qr }),
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...values: unknown[]) =>
      values.reduce<string>((text, value, index) => text.replace(`{${index}}`, String(value)), key),
    intl: 'vi-VN',
  }),
}));
vi.mock('@/shared/lib', () => ({ formatDateTime: (instant: string) => `formatted ${instant}` }));
vi.mock('@/shared/platform', () => ({ printDocument: vi.fn() }));
import { CheckInSuccess } from './check-in-success';

const room = {
  id: 'room-a',
  roomId: 'r-102',
  roomCode: '102',
  roomTypeId: 'deluxe',
  checkedInAt: '2026-10-31T17:30:00Z',
  occupants: [
    { id: 'p-1', fullName: 'Trần Bình', isPrimary: false },
    { id: 'p-2', fullName: 'Lê Hoa', isPrimary: true },
  ],
};
const result = (guestUrl: string) =>
  ({
    booking: { checkOut: '2026-11-02T05:00:00Z', rooms: [room] },
    guestCredential: { reservationId: 'reservation', guestUrl, expiresAt: '2026-11-02T05:00:00Z', accessToken: 't' },
  }) as unknown as CheckInResult;
const render = (guestUrl = 'https://guest.example/#q') =>
  renderToStaticMarkup(
    <UIProvider>
      <CheckInSuccess
        dependencies={{ client: {}, sessionScope: 's', accommodationId: 'h' } as never}
        result={result(guestUrl)}
        room={room as never}
        roomTypeName="Phòng Đơn"
        timeZone="Asia/Ho_Chi_Minh"
        canReadHotel
      />
    </UIProvider>,
  );
const inOrder = (markup: string, ...texts: string[]) => {
  let place = 0;
  for (const text of texts) {
    place = markup.indexOf(text, place);
    expect(place, text).toBeGreaterThanOrEqual(0);
  }
};

describe('the handed-over room', () => {
  it('reads top to bottom as the room, who stays and the QR, in hotel time', () => {
    state.qr = {};
    inOrder(
      render(),
      'Đã giao phòng 102',
      'Lê Hoa đã nhận phòng',
      'Phòng 102',
      'Đang có khách',
      'Phòng Đơn',
      'Nhận phòng',
      // 17:30Z is already the next day at the hotel.
      '01/11/2026 · 00:30',
      'Dự kiến trả',
      '02/11/2026 · 12:00',
      'Khách lưu trú',
      'Trần Bình',
      'Đi cùng',
      'Lê Hoa',
      'Đại diện',
      'QR dịch vụ phòng',
      'Mời khách quét để sử dụng dịch vụ',
      'Hiệu lực đến formatted 2026-11-02T05:00:00Z',
      'In mã QR',
    );
  });

  it('never shows the stay id as a code', () => {
    state.qr = {};
    const markup = render();
    expect(markup).not.toContain('Mã lưu trú');
    expect(markup).not.toContain('>reservation<');
  });

  it('prints the same paper the guest would get at the Extension, with the hotel name', () => {
    state.qr = {};
    inOrder(render(), 'Khách sạn Sông Hàn', 'Chào mừng quý khách', 'PHÒNG 102', 'Dịch vụ trong tầm tay');
  });

  it('waits for a usable QR without showing the print action', () => {
    state.qr = {};
    const markup = render('');
    expect(markup).toContain('Đang tải QR…');
    expect(markup).not.toContain('In mã QR');
    expect(markup).toContain('Đã giao phòng 102');
  });

  it('says the check-in went through and offers a retry when the QR cannot be fetched', () => {
    state.qr = { isError: true };
    const markup = render('');
    expect(markup).toContain('Phòng đã nhận khách. Chưa tải được QR, vui lòng thử lại.');
    expect(markup).toContain('Tải lại QR');
    expect(markup).not.toContain('In mã QR');
  });

  it('uses the fresh QR once it arrives', () => {
    state.qr = { data: { guestUrl: 'https://guest.example/#fresh', expiresAt: '2026-11-02T05:00:00Z' } };
    expect(render('')).toContain('In mã QR');
  });
});
