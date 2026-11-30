import { describe, expect, it } from 'vitest';
import type { AuditEvent } from '@repo/entities/audit';
import {
  auditBusinessSummary,
  auditChangeDelta,
  auditDetailChanges,
  auditContext,
  auditFieldValue,
  auditVisibleDetails,
  type PresentationContext,
} from './audit-presentation';
const base: AuditEvent = {
  id: 'event',
  actionCode: 'service.cash_received',
  actorType: 'STAFF',
  actorId: 'staff',
  actorName: 'Thu',
  targetType: 'service_order',
  targetId: 'order',
  occurredAt: '2026-10-18T07:00:00Z',
  recordedAt: '2026-10-18T07:00:00Z',
  changes: {},
  details: {},
  links: [],
  reason: null,
  correlationId: null,
};
const context = (patch: Partial<AuditEvent> = {}): PresentationContext => ({
  event: { ...base, ...patch },
  locale: 'vi-VN',
  timeZone: 'Asia/Ho_Chi_Minh',
  t: (key) => key,
});
describe('hotel audit business presentation', () => {
  it('shows VND cash and room/booking context rather than opaque references', () => {
    const c = context({
      details: { amount: 30000 },
      links: [
        { entityType: 'room', entityId: 'opaque-room', entityLabel: '110' },
        { entityType: 'booking', entityId: 'opaque-booking', entityLabel: 'BK26-0010' },
      ],
    });
    expect(auditBusinessSummary(c)).toMatch(/30\.000\s*₫/);
    expect(auditContext(c.event, c.t)).toBe('phòng 110 · đặt phòng BK26-0010');
  });
  it('formats dates in hotel time and calendar dates without shifting their day', () => {
    expect(auditFieldValue('expectedEndAt', '2026-10-18T07:30:00Z', context())).toContain('14:30');
    expect(auditFieldValue('documentDate', '2026-10-18', context())).toBe('18/10/2026');
  });
  it('shows real room move and task/payment status labels', () => {
    const c = context({
      links: [
        { entityType: 'room', entityId: 'old', entityLabel: '101' },
        { entityType: 'room', entityId: 'new', entityLabel: '202' },
      ],
    });
    expect(auditFieldValue('roomId', 'old', c)).toBe('101');
    expect(auditFieldValue('roomId', 'new', c)).toBe('202');
    expect(auditFieldValue('status', 'BROADCASTED', c)).toBe('Chờ nhận việc');
    expect(auditFieldValue('paymentMethod', 'BANK_TRANSFER', c)).toBe('Chuyển khoản');
    expect(auditFieldValue('paymentMode', 'PAID', c)).toBe('Đã trả');
    expect(auditFieldValue('paymentMode', 'LATER', c)).toBe('Trả sau');
    expect(auditFieldValue('payMethod', 'EWALLET', c)).toBe('Ví điện tử');
  });
  it('uses historical item names with quantities and VND prices without exposing ids or JSON', () => {
    const result = auditFieldValue(
      'items',
      [{ itemId: '0274c345-4400-4bdc-abcd-6636bc577112', itemName: 'Nước suối', qty: 3, unitPrice: 10000 }],
      context(),
    );
    expect(result).toContain('Nước suối');
    expect(result).toContain('Số lượng: 3');
    expect(result).toMatch(/10\.000\s*₫/);
    expect(result).not.toContain('0274');
    expect(result).not.toContain('{');
  });
  it('shows role and permission names while keeping unknown references explicitly unavailable', () => {
    expect(auditFieldValue('role_codes', ['manager', 'housekeeper'], context())).toBe('Quản lý\nBuồng phòng');
    expect(auditFieldValue('permission_codes', ['audit.event.read'], context())).not.toContain('audit.event.read');
    expect(auditFieldValue('ownerStaffId', 'dev-housekeeper-a', context())).toBe('Tên chưa được lưu trong lịch sử');
    expect(auditContext(context().event, (key) => key)).toBe('');
  });
  it('distinguishes inspection origin and uses immutable assignment labels in summaries', () => {
    const c = context({
      actionCode: 'task.assign',
      details: { origin: 'checkout_inspection', ownerStaffName: 'Lan' },
      changes: {
        ownerStaffId: { before: 'a', after: 'b', beforeLabel: 'An', afterLabel: 'Lan' },
        status: { before: 'BROADCASTED', after: 'CLAIMED' },
      },
    });
    expect(auditBusinessSummary(c)).toBe('Kiểm phòng trước trả phòng · Trạng thái: Chờ nhận việc → Đã nhận việc');
    expect(auditVisibleDetails(c.event)).toContainEqual(['ownerStaffName', 'Lan']);
  });
  it('formats configuration maps with business field names and monetary units', () => {
    const c = context({ actionCode: 'configuration.update', details: { key: 'stay.surcharge' } });
    expect(auditContext(c.event, c.t)).toBe('Phụ thu nhận sớm, trả muộn');
    const text = auditFieldValue('value', { earlyCheckInPerHour: 50000, graceMinutes: 15 }, c);
    expect(text).toMatch(/50\.000\s*₫/);
    expect(text).not.toContain('graceMinutes');
  });
  it('names the deposit policy fields as the deposit, not as a tax rate', () => {
    const c = context({ actionCode: 'configuration.update', details: { key: 'booking.deposit' } });
    expect(auditFieldValue('value', { enabled: false, percent: 25 }, c)).toBe(
      'Đề nghị đặt cọc: Không · Tiền cọc đề nghị: 25%',
    );
    const vat = context({ actionCode: 'configuration.update', details: { key: 'tax.vat' } });
    expect(auditFieldValue('value', { percent: 8 }, vat)).toBe('Thuế suất: 8%');
  });
  it('does not guess the unit of an old voucher update with no type snapshot', () => {
    expect(
      auditFieldValue(
        'value',
        15,
        context({ actionCode: 'pricing.voucher.updated', details: { voucherType: 'PERCENT' } }),
      ),
    ).toBe('15%');
    expect(auditFieldValue('value', 15, context({ actionCode: 'pricing.voucher.updated' }))).toBe(
      '15 (Đơn vị chưa được lưu)',
    );
  });
  it('preserves actual business names and public codes even when they match enum or translation keys', () => {
    const c = context();
    expect(auditFieldValue('name', 'READY', c)).toBe('READY');
    expect(auditFieldValue('name', 'true', c)).toBe('true');
    expect(auditFieldValue('code', 'manager', c)).toBe('manager');
    expect(auditFieldValue('itemName', 'CARD', c)).toBe('CARD');
    expect(auditFieldValue('description', 'Bảo trì', { ...c, t: () => 'translated' })).toBe('Bảo trì');
    expect(auditFieldValue('status', 'READY', c)).toBe('Sẵn sàng');
  });
  it('does not expose collector id or empty invented personal snapshots', () => {
    expect(
      auditVisibleDetails({ ...base, details: { collectedBy: 'private-id', collectedByName: 'Lan', version: 4 } }),
    ).toEqual([['collectedByName', 'Lan']]);
    expect(auditVisibleDetails({ ...base, details: { collectedBy: 'private-id' } })).toEqual([
      ['collectedByName', null],
    ]);
  });
});

describe('audit drawer interpretation', () => {
  it('computes currency difference only from recorded numeric values', () => {
    expect(auditChangeDelta('priceDay', 650000, 500000, context())).toMatch(/Giảm 150\.000\s*₫ \(23,1%\)/);
    expect(auditChangeDelta('amount', 0, 30000, context())).toMatch(/Tăng 30\.000\s*₫$/);
    expect(auditChangeDelta('amount', null, 30000, context())).toBeUndefined();
    expect(auditChangeDelta('amount', 'unknown', 30000, context())).toBeUndefined();
    expect(auditChangeDelta('value', 10, 20, context())).toBeUndefined();
    expect(auditChangeDelta('deltaPct', 15, 12, context())).toBe('Giảm 3 điểm phần trăm');
  });
  it('puts meaningful operational changes first without rendering unchanged or technical fields', () => {
    const event = context({
      changes: {
        name: { before: 'A', after: 'B' },
        status: { before: 'PENDING', after: 'RECEIVED' },
        amount: { before: 30000, after: 30000 },
        internalToken: { before: 'x', after: 'y' },
        content: { changed: true },
      },
    }).event;
    expect(auditDetailChanges(event).map(([key]) => key)).toEqual(['status', 'name', 'content']);
  });
});
