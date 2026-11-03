import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '@di/ui';
import type { Folio } from '@repo/entities/folio';

type ReactQuery = typeof import('@tanstack/react-query');

const state = vi.hoisted(() => ({
  folio: {} as { data?: Partial<Folio>; isLoading?: boolean; isError?: boolean; refetch?: () => void },
  enabled: undefined as boolean | undefined,
}));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<ReactQuery>()),
  useQuery: (options: { enabled?: boolean }) => {
    state.enabled = options.enabled;
    return state.folio;
  },
}));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({
    t: (key: string, ...values: unknown[]) =>
      values.reduce<string>((text, value, index) => text.replace(`{${index}}`, String(value)), key),
    intl: 'vi-VN',
  }),
}));
import { CheckInMoneyStep } from './check-in-money-step';

const render = (folio: typeof state.folio, { canRead = true, roomCount = 1 } = {}) => {
  state.folio = folio;
  return renderToStaticMarkup(
    <UIProvider>
      <CheckInMoneyStep
        dependencies={{ client: {}, sessionScope: 's', accommodationId: 'h' } as never}
        bookingId="b"
        roomCount={roomCount}
        canRead={canRead}
      />
    </UIProvider>,
  );
};
const charges = (...types: string[]) => types.map((type) => ({ id: type, type, amount: 1, voidedAt: null }));
const folio = (over: Record<string, unknown>) =>
  ({
    data: { total: 2200000, vat: 200000, balance: 1700000, charges: charges('ROOM'), payments: [], ...over },
  }) as unknown as typeof state.folio;

describe('the money of a check-in', () => {
  it('says what the total really holds', () => {
    expect(render(folio({}))).toContain('Tiền phòng và VAT');
    expect(render(folio({ vat: 0 }))).toContain('>Tiền phòng<');
    expect(render(folio({ charges: charges('ROOM', 'SERVICE') }))).toContain('Tiền phòng, VAT và các khoản khác');
    expect(render(folio({ vat: 0, charges: charges('ROOM', 'SERVICE') }))).toContain('Tiền phòng và các khoản khác');
  });

  it('shows what was deposited, what is left and how the bar stands', () => {
    const markup = render(folio({}));
    expect(markup).toContain('Khách đã cọc');
    expect(markup).toContain('500.000');
    expect(markup).toContain('1.700.000');
    expect(markup).toContain('aria-valuenow="23"');
    expect(markup).toContain('Khách trả phần còn lại khi trả phòng.');
  });

  it('counts refunds out of the deposit and keeps the bar inside its range', () => {
    expect(render(folio({ balance: 2200000 }))).toContain('aria-valuenow="0"');
    expect(render(folio({ balance: 2500000 }))).toContain('aria-valuenow="0"');
    expect(render(folio({ total: 0, vat: 0, balance: 0 }))).toContain('aria-valuenow="0"');
  });

  it('says plainly when nothing or too much is left', () => {
    expect(render(folio({ balance: 0 }))).toContain('Khách đã trả đủ.');
    const over = render(folio({ balance: -100000 }));
    expect(over).toContain('Khách đã trả dư 100.000');
    expect(over).toContain('aria-valuenow="100"');
  });

  it('says the amounts cover the whole booking when it has several rooms', () => {
    expect(render(folio({}), { roomCount: 3 })).toContain('Số tiền tính cho cả 3 phòng của đặt phòng.');
    expect(render(folio({}))).not.toContain('Số tiền tính cho cả');
  });

  it('reads nothing without the permission and says check-in still works', () => {
    const markup = render({}, { canRead: false });
    expect(state.enabled).toBe(false);
    expect(markup).toContain('Bạn chưa có quyền xem tiền của đặt phòng. Vẫn giao phòng được bình thường.');
  });

  it('offers a retry when the read fails and says check-in still works', () => {
    const markup = render({ isError: true, refetch: vi.fn() });
    expect(markup).toContain('Chưa tải được tiền của khách. Vẫn giao phòng được bình thường.');
    expect(markup).toContain('Thử lại');
  });

  it('never asks for money', () => {
    const markup = render(folio({}));
    expect(markup).not.toContain('<input');
    expect(markup).not.toContain('Số tiền thu');
  });
});
