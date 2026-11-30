import type { ClientPlatform } from '@repo/shared/config';
import type { MyAccess } from './access.schema';

/** Only the authoritative property read decides plan availability, independently of roles, duty and PMS mode. */
export function subscriptionGate(
  actorType: string | undefined,
  access: Pick<MyAccess, 'subscriptionState'> | undefined,
  platform: ClientPlatform,
) {
  if (actorType !== 'OWNER' && actorType !== 'STAFF') return null;
  const state = access?.subscriptionState;
  if (!state || state === 'USABLE') return null;
  return {
    state,
    title: state === 'SUBSCRIPTION_EXPIRED' ? 'Gói sử dụng đã hết hạn' : 'Cơ sở chưa có gói sử dụng',
    body:
      actorType === 'OWNER'
        ? 'Các tính năng vận hành đang tạm khóa. Dữ liệu của bạn vẫn được giữ nguyên.'
        : 'Vui lòng liên hệ quản lý khách sạn để được hỗ trợ.',
    hint: actorType === 'OWNER' && platform === 'IOS' ? 'Vui lòng chọn gói trên trang quản trị StayFlow.' : undefined,
    canChoosePlan: actorType === 'OWNER' && platform !== 'IOS',
  };
}
