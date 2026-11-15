import { ContentDialog } from '@di/ui/option-dialog.native';
import { useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  Calendar,
  Card,
  ChevronRight,
  FormSection,
  History,
  InteractionRow,
  LoadFailedState,
  LoadingSkeleton,
  Mail,
  Phone,
  ShieldCheck,
  Stack,
  StatusPill,
  Text,
  ToastNotice,
  XStack,
} from '@di/ui';
import { staffActivitiesQueryOptions, staffActivityLabel, type Staff } from '@repo/entities/staff';
import { staffAccessQueryOptions } from '@repo/entities/access';
import type { HttpClient } from '@repo/shared/api';
import { formatPhone, personInitials } from '@repo/shared/lib';
import {
  developmentPreviewEnabled,
  isDevelopmentPreviewId,
  mobileListCardFrame,
  useMobileIconFrame,
  useMobileText,
} from '../../../shared/lib';
import { MobileEmptyCard } from '../../../widgets/mobile-empty-card';
import { developmentStaffActivities } from '../lib/staff-preview';

export function StaffDetailPage({
  dependencies,
  staff,
  onStatus,
  onAccess,
  onActivities,
}: {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  staff: Staff;
  onStatus?: (active: boolean) => Promise<Staff>;
  onAccess?: (staff: Staff) => void;
  onActivities?: (staff: Staff) => void;
}) {
  const { t, message, errorText, formatDate, formatClock } = useMobileText();
  const { darkFrame: iconDarkFrame } = useMobileIconFrame();
  const { client, sessionScope, accommodationId } = dependencies;
  const preview = developmentPreviewEnabled && isDevelopmentPreviewId(staff.id);
  const access = useQuery({
    ...staffAccessQueryOptions(client, sessionScope, accommodationId, staff.id),
    enabled: Boolean(onAccess) && !preview,
  });
  const activities = useQuery({
    ...staffActivitiesQueryOptions(client, sessionScope, accommodationId, { staffId: staff.id, size: 2 }),
    enabled: Boolean(onActivities) && !preview,
  });
  const activityData = preview ? developmentStaffActivities(accommodationId, staff.id, { size: 2 }) : activities.data;
  const accessCount = preview ? 8 : access.data?.permissionCodes.length;
  const [current, setCurrent] = useState(staff);
  const [confirm, setConfirm] = useState(false);
  const status = useMutation({
    mutationFn: async (active: boolean) => {
      if (preview) return { ...current, active, updatedAt: new Date().toISOString() };
      if (!onStatus) throw new Error('Status action unavailable');
      return onStatus(active);
    },
    retry: false,
    gcTime: 0,
    onSuccess: (result) => {
      setCurrent(result);
      setConfirm(false);
    },
  });
  return (
    <Stack paddingHorizontal="$lg" paddingTop={8} paddingBottom={48} gap={20} backgroundColor="$surfaceWhiteThemed">
      <Card padding={16} {...mobileListCardFrame}>
        <XStack gap={14} alignItems="center">
          <Stack
            width={56}
            height={56}
            flexShrink={0}
            borderRadius="$circle"
            backgroundColor="$mobileIconSurface"
            alignItems="center"
            justifyContent="center"
            $theme-dark={iconDarkFrame}
          >
            {/* A line height tall enough for a capital's accent ("Á"), which a bare 24px line clipped (R6-16). */}
            <Text fontSize={18} lineHeight={24} fontWeight="bold" color="$mobileActionLink">
              {personInitials(current.name)}
            </Text>
          </Stack>
          <Stack flex={1} minWidth={0} gap={7}>
            <Text numberOfLines={2} fontSize={20} lineHeight={26} fontWeight="bold" color="$mobileTextPrimary">
              {current.name}
            </Text>
            <StatusPill compact tone={current.active ? 'success' : 'neutral'}>
              {current.active ? t('Đang hoạt động') : t('Tạm ngưng')}
            </StatusPill>
          </Stack>
        </XStack>
      </Card>

      <FormSection title={t('Thông tin liên hệ')}>
        <Card overflow="hidden" {...mobileListCardFrame}>
          <DetailInfoRow icon={<Mail size={18} color="$actionTextThemed" />} label={t('Email')} value={current.email} />
          {current.phone && (
            <DetailInfoRow
              icon={<Phone size={18} color="$actionTextThemed" />}
              label={t('Số điện thoại')}
              value={formatPhone(current.phone)}
            />
          )}
          <DetailInfoRow
            icon={<Calendar size={18} color="$actionTextThemed" />}
            label={t('Ngày tham gia')}
            value={formatDate(current.createdAt)}
            last
          />
        </Card>
      </FormSection>

      {onAccess && (
        <Card overflow="hidden" {...mobileListCardFrame}>
          <InteractionRow
            minHeight={76}
            padding={14}
            borderWidth={0}
            borderRadius={16}
            backgroundColor="transparent"
            accessible
            accessibilityRole="button"
            accessibilityLabel={t('Vai trò và quyền hạn')}
            onPress={() => {
              if (!preview) onAccess(current);
            }}
            pressStyle={{ backgroundColor: '$operationsSurfaceSubtleThemed' }}
          >
            <XStack flex={1} minWidth={0} gap={12} alignItems="center">
              <Stack
                width={40}
                height={40}
                flexShrink={0}
                borderRadius={12}
                backgroundColor="$mobileIconSurface"
                alignItems="center"
                justifyContent="center"
                $theme-dark={iconDarkFrame}
              >
                <ShieldCheck size={20} color="$actionTextThemed" />
              </Stack>
              <Stack flex={1} minWidth={0} gap={3}>
                <Text fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
                  {t('Quyền truy cập')}
                </Text>
                <Text numberOfLines={2} fontSize={13} lineHeight={19} color="$mobileTextSecondary">
                  {access.isPending && !preview
                    ? t('Đang tải…')
                    : accessCount !== undefined
                      ? t('{0} quyền được cấp', accessCount)
                      : t('Thêm, sửa hoặc gỡ quyền')}
                </Text>
              </Stack>
              <ChevronRight size={18} strokeWidth={2} color="$mobileTextSecondary" />
            </XStack>
          </InteractionRow>
        </Card>
      )}

      {onActivities && (
        <FormSection
          title={t('Hoạt động gần đây')}
          action={
            <Button
              compactAction
              intent="ghost"
              onPress={() => {
                if (!preview) onActivities(current);
              }}
            >
              {t('Xem tất cả')}
            </Button>
          }
        >
          {activities.isPending && !preview && <LoadingSkeleton rows={2} />}
          {activities.isError && !preview && (
            <ToastNotice tone="error" eventKey={activities.error}>
              {errorText(activities.error)}
            </ToastNotice>
          )}
          {activities.isError && !preview && !activities.data && (
            <LoadFailedState
              message={t('Chưa tải được hoạt động gần đây.')}
              onRetry={() => void activities.refetch()}
            />
          )}
          {activityData?.items.length === 0 && (
            <MobileEmptyCard
              icon={<History size={22} color="$actionTextThemed" />}
              title={t('Chưa có hoạt động được ghi nhận.')}
              hint={t('Hoạt động của nhân viên sẽ hiển thị tại đây.')}
            />
          )}
          {activityData && activityData.items.length > 0 && (
            <Card overflow="hidden" {...mobileListCardFrame}>
              {activityData.items.map((item, index, items) => (
                <XStack
                  key={item.id}
                  minHeight={68}
                  gap={12}
                  paddingHorizontal={14}
                  paddingVertical={12}
                  alignItems="center"
                  borderBottomWidth={index < items.length - 1 ? 0.5 : 0}
                  borderColor="$operationsBorderThemed"
                >
                  <Stack
                    width={36}
                    height={36}
                    flexShrink={0}
                    borderRadius={12}
                    backgroundColor="$mobileIconSurface"
                    alignItems="center"
                    justifyContent="center"
                    $theme-dark={iconDarkFrame}
                  >
                    <History size={17} color="$actionTextThemed" />
                  </Stack>
                  <Stack flex={1} minWidth={0} gap={4}>
                    <Text fontSize={14} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
                      {message(staffActivityLabel(item))}
                    </Text>
                    <XStack gap={8} alignItems="center">
                      <Text fontSize={12} lineHeight={18} color="$mobileTextSecondary">
                        {formatDate(item.occurredAt)}
                      </Text>
                      <Text fontSize={12} lineHeight={18} color="$mobileTextSecondary">
                        {formatClock(item.occurredAt)}
                      </Text>
                    </XStack>
                  </Stack>
                </XStack>
              ))}
            </Card>
          )}
        </FormSection>
      )}

      {status.isSuccess && <ToastNotice tone="success">{t('Đã cập nhật trạng thái tài khoản.')}</ToastNotice>}
      {onStatus && (
        <Button
          width="100%"
          intent={current.active ? 'outline' : 'primary'}
          disabled={status.isPending}
          onPress={() => {
            status.reset();
            setConfirm(true);
          }}
        >
          {current.active ? t('Tạm ngưng tài khoản') : t('Kích hoạt tài khoản')}
        </Button>
      )}
      {onStatus && confirm && (
        <ContentDialog
          title={current.active ? t('Tạm ngưng tài khoản?') : t('Kích hoạt lại tài khoản?')}
          onClose={() => {
            if (!status.isPending) setConfirm(false);
          }}
        >
          <Text>
            {current.active
              ? t('Nhân viên sẽ bị đăng xuất và không thể đăng nhập. Lịch sử và quyền hạn vẫn được giữ lại.')
              : t('Nhân viên sẽ có thể đăng nhập lại với quyền hạn hiện có.')}
          </Text>
          {status.isError && (
            <ToastNotice tone="error" eventKey={status.error}>
              {errorText(status.error)}
            </ToastNotice>
          )}
          <Button
            intent={current.active ? 'danger' : 'primary'}
            disabled={status.isPending}
            onPress={() => status.mutate(!current.active)}
          >
            {status.isPending
              ? t('Đang cập nhật…')
              : current.active
                ? t('Xác nhận tạm ngưng')
                : t('Xác nhận kích hoạt')}
          </Button>
          <Button intent="ghost" disabled={status.isPending} onPress={() => setConfirm(false)}>
            {t('Hủy')}
          </Button>
        </ContentDialog>
      )}
    </Stack>
  );
}

function DetailInfoRow({
  icon,
  label,
  value,
  last = false,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  last?: boolean;
}) {
  const { darkFrame } = useMobileIconFrame();
  return (
    <XStack
      minHeight={64}
      paddingHorizontal={14}
      paddingVertical={10}
      gap={12}
      alignItems="center"
      borderBottomWidth={last ? 0 : 0.5}
      borderColor="$operationsBorderThemed"
    >
      <Stack
        width={36}
        height={36}
        flexShrink={0}
        borderRadius={12}
        backgroundColor="$mobileIconSurface"
        alignItems="center"
        justifyContent="center"
        $theme-dark={darkFrame}
      >
        {icon}
      </Stack>
      <Stack flex={1} minWidth={0} gap={2}>
        <Text fontSize={12} lineHeight={17} color="$mobileTextSecondary">
          {label}
        </Text>
        <Text numberOfLines={2} fontSize={14} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
          {value}
        </Text>
      </Stack>
    </XStack>
  );
}
