import type { EinvoiceConfig } from '@repo/entities/configuration';
import type { ConnectionTest, EinvoiceProvider } from '@repo/entities/einvoice';

type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';
/** Labels are Vietnamese catalog keys; the widget translates them. */
export interface ProviderStatus {
  tone: Tone;
  label: string;
  /** What the state means for issuing invoices; null when the label says it all. */
  note: string | null;
}

/**
 * R5-09: one honest status of the hotel's MISA issuing, from what the backend actually knows. The saved connection
 * keeps no "connected" flag (a connection test answers only the person who ran it), so a saved, enabled connection
 * is "not tested" until this visit tests it. `policy` is `einvoice.config` (null when the caller may not read it):
 * with manual issuing, invoices are drafted here, issued in MISA by hand and their numbers recorded back, so issued
 * invoices with no connection are expected.
 */
export function providerStatus(
  provider: EinvoiceProvider | null,
  test: ConnectionTest | undefined,
  policy: EinvoiceConfig | null,
): ProviderStatus {
  const manual = policy?.issueMode === 'MANUAL_DRAFT';
  const viaProvider = policy?.issueMode === 'PROVIDER_API';
  if (!provider)
    return {
      tone: viaProvider ? 'danger' : 'neutral',
      label: 'Chưa kết nối',
      note: viaProvider
        ? 'Quy định chọn phát hành qua nhà cung cấp nhưng chưa có kết nối MISA: hóa đơn chưa phát hành được.'
        : 'Hóa đơn được lập nháp tại đây, phát hành trên MISA rồi ghi lại số hóa đơn.',
    };
  if (test && !test.connected)
    return { tone: 'danger', label: 'Không kết nối được', note: 'Kiểm tra địa chỉ API và thông tin đăng nhập.' };
  if (!provider.enabled)
    return {
      tone: viaProvider ? 'warning' : 'neutral',
      label: 'Đã lưu, đang tắt',
      note: viaProvider
        ? 'Quy định chọn phát hành qua nhà cung cấp nhưng kết nối đang tắt: hóa đơn chưa phát hành được.'
        : 'Kiểm tra kết nối, rồi bật phát hành qua MISA khi sẵn sàng.',
    };
  if (test) return { tone: 'success', label: 'Kết nối được', note: manualNote(manual) };
  return { tone: 'info', label: 'Đã bật, chưa kiểm tra', note: manualNote(manual) };
}

const manualNote = (manual: boolean) =>
  manual ? 'Quy định đang chọn phát hành thủ công, nên hóa đơn chưa gửi qua MISA.' : null;
