import type { ReactElement } from 'react';
import { LoadFailedState, Text, ToastNotice } from '@di/ui';
import { HotelSwitch } from '@di/ui/desktop.web';
import type { Identity } from '@repo/entities/session';
import type { Translate } from '@repo/shared/i18n';
import type { WorkspaceAccess } from './use-workspace-access';

/**
 * The header hotel card: an Owner switches between their hotels (back to the section's start), a Staff sees the one
 * hotel they work in. Undefined for accounts outside a hotel.
 */
export function workspaceHotelSelector({
  identity,
  access,
  path,
  selectHotel,
  navigate,
  t,
}: {
  identity: Identity;
  access: Pick<WorkspaceAccess, 'staff' | 'accommodation' | 'hotels' | 'menu' | 'requestedHotel'>;
  /** The screen on show. */
  path: string;
  selectHotel: (id: string) => void;
  navigate: (path: string) => void;
  t: Translate;
}): ReactElement | undefined {
  const { staff, accommodation, hotels, menu, requestedHotel } = access;
  return identity.type === 'OWNER' ? (
    <HotelSwitch
      name={accommodation?.name ?? t('Khách sạn')}
      code={accommodation?.code}
      menuLabel={t('Chọn khách sạn')}
      switchLabel={t('Khách sạn: {0}. Chọn khách sạn khác', accommodation?.name ?? '')}
      staticLabel={accommodation?.name ? t('Khách sạn: {0}', accommodation.name) : undefined}
      options={(hotels.data ?? []).map((h) => ({ id: h.id, name: h.name }))}
      onSelect={(id) => {
        selectHotel(id);
        const section = menu.find((item) => path.startsWith(item.path));
        if (section && (path !== section.path || requestedHotel !== undefined)) navigate(section.path);
      }}
      footer={
        hotels.isError ? (
          <>
            <ToastNotice
              tone="error"
              action={{ label: t('Thử lại'), onPress: () => void hotels.refetch() }}
              eventKey={hotels.error}
            >
              {t('Không tải được khách sạn.')}
            </ToastNotice>
            <LoadFailedState message={t('Chưa tải được khách sạn.')} onRetry={() => void hotels.refetch()} />
          </>
        ) : hotels.isPending ? (
          <Text muted fontSize={12}>
            {t('Đang tải khách sạn…')}
          </Text>
        ) : hotels.isSuccess && !accommodation ? (
          <Text fontSize={12}>{t('Chưa có khách sạn. Liên hệ đối tác phụ trách.')}</Text>
        ) : undefined
      }
    />
  ) : staff && accommodation ? (
    // Staff work in one hotel: the same card names it, without a choice (R6 Low).
    <HotelSwitch
      name={accommodation.name}
      code={accommodation.code}
      menuLabel={t('Chọn khách sạn')}
      switchLabel={t('Khách sạn: {0}. Chọn khách sạn khác', accommodation.name)}
      staticLabel={t('Khách sạn: {0}', accommodation.name)}
      options={[{ id: accommodation.id, name: accommodation.name }]}
      onSelect={() => undefined}
    />
  ) : undefined;
}
