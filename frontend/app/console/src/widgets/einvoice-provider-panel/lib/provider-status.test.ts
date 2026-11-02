import { expect, it } from 'vitest';
import type { EinvoiceConfig } from '@repo/entities/configuration';
import type { EinvoiceProvider } from '@repo/entities/einvoice';
import { providerStatus } from './provider-status';

const policy = (issueMode: EinvoiceConfig['issueMode']) => ({ issueMode, providerMode: 'SANDBOX' }) as EinvoiceConfig;
const saved = (enabled: boolean): EinvoiceProvider => ({
  provider: 'MISA',
  endpoint: 'https://misa.example.test',
  enabled,
  taxCode: '0101234567',
  username: 'hotel',
  hasSecret: true,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
});

it('explains manual issuing when no MISA connection is saved', () => {
  const status = providerStatus(null, undefined, policy('MANUAL_DRAFT'));
  expect(status).toMatchObject({ tone: 'neutral', label: 'Chưa kết nối' });
  expect(status.note).toContain('phát hành trên MISA rồi ghi lại số hóa đơn');
  // A caller who may not read policies still gets the connection state, never a guessed issue mode.
  expect(providerStatus(null, undefined, null).label).toBe('Chưa kết nối');
});

it('warns when the policy issues through the provider but the connection cannot', () => {
  expect(providerStatus(null, undefined, policy('PROVIDER_API')).tone).toBe('danger');
  expect(providerStatus(saved(false), undefined, policy('PROVIDER_API'))).toMatchObject({
    tone: 'warning',
    label: 'Đã lưu, đang tắt',
  });
});

it('never calls a saved connection connected until a test in this visit says so', () => {
  expect(providerStatus(saved(true), undefined, policy('PROVIDER_API'))).toMatchObject({
    tone: 'info',
    label: 'Đã bật, chưa kiểm tra',
    note: null,
  });
  expect(providerStatus(saved(true), { connected: true, templates: [] }, policy('PROVIDER_API')).tone).toBe('success');
  expect(providerStatus(saved(false), { connected: false, templates: [] }, null).label).toBe('Không kết nối được');
  expect(providerStatus(saved(true), undefined, policy('MANUAL_DRAFT')).note).toContain('phát hành thủ công');
});
