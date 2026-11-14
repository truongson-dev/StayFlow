import { cashSummaryTitle } from '../../widgets/home-back-office';
import { MobileHeader } from '../../widgets/mobile-header';
import type { WorkspaceText } from './workspace-context';
import { TAB_ROOT_SCREENS, type Screen } from './workspace-screen';

/** The workspace header: the title of the screen on display and a back arrow below the tab roots. */
export function WorkspaceHeader({
  screen,
  depth,
  busy,
  canReadCash,
  canReadDebts,
  returnToShiftSelection = false,
  text: { t, message },
  onBack,
}: {
  screen: Screen;
  depth: number;
  busy: boolean;
  canReadCash: boolean;
  canReadDebts: boolean;
  returnToShiftSelection?: boolean;
  text: WorkspaceText;
  onBack: () => void;
}) {
  return (
    <MobileHeader
      busy={busy}
      title={
        screen.name === 'opening'
          ? typeof screen.title === 'string'
            ? screen.title
            : message(screen.title)
          : screen.name === 'home' ||
              screen.name === 'channel' ||
              screen.name === 'settings' ||
              screen.name === 'staff' ||
              screen.name === 'notifications' ||
              screen.name === 'tasks'
            ? undefined
            : screen.name === 'scan-checkin'
              ? t('Check-in')
              : screen.name === 'task'
                ? t('Chi tiết công việc')
                : screen.name === 'history'
                  ? t('Lịch sử công việc')
                  : screen.name === 'accommodation'
                    ? t('Thông tin khách sạn')
                    : screen.name === 'configuration'
                      ? t('Cấu hình khách sạn')
                      : screen.name === 'business-policy'
                        ? t('Cấu hình nghiệp vụ')
                        : screen.name === 'system-flag'
                          ? t('Cấu hình hệ thống')
                          : screen.name === 'process-maps'
                            ? t('Quy trình vận hành')
                            : screen.name === 'process-map'
                              ? // A short title: the first card names the process in full (R7-android-27).
                                t('Chi tiết quy trình')
                              : screen.name === 'staff-detail'
                                ? t('Chi tiết nhân viên')
                                : screen.name === 'create-staff'
                                  ? t('Thêm nhân viên')
                                  : screen.name === 'staff-access'
                                    ? t('Quyền truy cập')
                                    : screen.name === 'staff-activity'
                                      ? t('Hoạt động nhân viên')
                                      : screen.name === 'end-shift'
                                        ? t('Kết thúc ca làm')
                                        : screen.name === 'cash-summary'
                                          ? t(cashSummaryTitle({ canReadCash, canReadDebts }))
                                          : screen.name === 'inventory'
                                            ? t('Kho hàng')
                                            : t('Lưu trú')
      }
      titleFontWeight={screen.name === 'scan-checkin' ? 'bold' : undefined}
      titleFontSize={screen.name === 'scan-checkin' ? 20 : undefined}
      titleLineHeight={screen.name === 'scan-checkin' ? 26 : undefined}
      onBack={
        depth > 1 && (!TAB_ROOT_SCREENS.has(screen.name) || (screen.name === 'settings' && returnToShiftSelection))
          ? onBack
          : undefined
      }
    />
  );
}
