import { formatStayTime, personInitials, translateUi, useUiLanguage } from '@/shared/lib';
import { useQuery } from '@tanstack/react-query';
import { staffProfileQueryOptions } from '@repo/entities/staff';
import { accommodationQueryOptions, accommodationTimeZone } from '@repo/entities/property';
import type { CreateTaskDependencies } from '@repo/features/create-task';
import { Button, Text, XStack, YStack, Mail, Building, Clock } from '@di/ui';
import type { Identity } from '@repo/entities/session';
import type { WorkShift } from '@repo/entities/staff';
import { hasPermission, type MyAccess } from '@repo/entities/access';
import { QueryFeedback } from '@/widgets/operation-feedback';
import { StaffActivity, type ActivityViewState } from '@/widgets/staff-activity';

const roleLabels: Record<string, string> = {
  receptionist: 'Lễ tân',
  manager: 'Quản lý',
  housekeeper: 'Buồng phòng',
  accountant: 'Kế toán',
  storekeeper: 'Thủ kho',
  owner: 'Chủ cơ sở',
};

export function ProfilePage({
  dependencies: d,
  hotelName,
  identity,
  access,
  shift,
  onEditProfile,
  activityView,
  onTask,
}: {
  dependencies: CreateTaskDependencies;
  hotelName: string;
  identity: Identity;
  access: MyAccess;
  shift: WorkShift | null;
  onEditProfile?: () => void;
  activityView?: ActivityViewState;
  onTask?: (id: string, view: ActivityViewState) => void;
}) {
  useUiLanguage();
  const staff = useQuery({
    ...staffProfileQueryOptions(d.client, d.sessionScope, d.accommodationId, identity.id),
    enabled: identity.type === 'STAFF' && hasPermission(access, 'staff.account.read'),
  });
  // The hotel clock: the shell reads the accommodation when the role may; this only observes that cached read.
  const timeZone = accommodationTimeZone(
    useQuery({ ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId), enabled: false }).data,
  );
  // `/me` carries the caller's own name; the staff profile, when readable, reflects edits made on this page.
  const ownName = staff.data?.name ?? (identity.type === 'STAFF' ? identity.name : null) ?? undefined;
  const name = ownName ?? identity.email ?? translateUi('Tài khoản nhân viên');
  const initials = personInitials(ownName, identity.email);
  const fields = [
    { label: 'Email', value: identity.email, icon: Mail },
    { label: translateUi('Khách sạn'), value: hotelName, icon: Building },
    ...(shift
      ? [
          {
            label: translateUi('Ca làm'),
            value: `${formatStayTime(shift.startedAt, timeZone)} – ${formatStayTime(shift.expectedEndAt, timeZone)}`,
            icon: Clock,
          },
        ]
      : []),
  ];
  return (
    <YStack gap={16} flexGrow={1}>
      <XStack
        gap={12}
        minHeight={88}
        padding={14}
        borderWidth={1}
        borderColor="$operationsBorderThemed"
        borderRadius={12}
        backgroundColor="$surfaceWhiteThemed"
        alignItems="center"
      >
        <YStack
          width={56}
          height={56}
          flexShrink={0}
          borderRadius={28}
          backgroundColor="$operationsInfoSurfaceThemed"
          alignItems="center"
          justifyContent="center"
        >
          <Text fontSize={22} lineHeight={28} fontWeight="700" color="$operationsActionThemed">
            {initials}
          </Text>
        </YStack>
        <YStack flex={1} minWidth={0} gap={6}>
          <Text fontSize={20} lineHeight={28} fontWeight="700" style={{ overflowWrap: 'anywhere' }}>
            {name}
          </Text>
          <Text fontSize={14} lineHeight={24} color="$operationsTextMutedThemed">
            {access.roleCodes.map((code) => translateUi(roleLabels[code] ?? code)).join(' · ')}
          </Text>
          {shift && (
            <Text fontSize={14} lineHeight={24} color="$operationsOnlineTextThemed">
              {translateUi('Đang trực')}
            </Text>
          )}
        </YStack>
      </XStack>
      <QueryFeedback
        pending={staff.isLoading}
        error={staff.error}
        failed={translateUi('Chưa tải được hồ sơ.')}
        loaded={!!staff.data}
        onRetry={() => void staff.refetch()}
      />
      <YStack
        gap={0}
        paddingHorizontal={12}
        borderWidth={1}
        borderColor="$operationsBorderThemed"
        borderRadius={12}
        backgroundColor="$surfaceWhiteThemed"
      >
        {fields
          .filter((field) => field.value)
          .map((field, index) => (
            <XStack
              key={translateUi(field.label)}
              gap={10}
              minHeight={52}
              paddingVertical={10}
              borderTopWidth={index === 0 ? 0 : 1}
              borderColor="$operationsBorderThemed"
              alignItems="center"
            >
              <field.icon size={18} color="$operationsTextMutedThemed" />
              <Text width={64} flexShrink={0} variant="body" color="$operationsTextMutedThemed">
                {translateUi(field.label)}
              </Text>
              <Text flex={1} minWidth={0} variant="body" style={{ overflowWrap: 'anywhere' }}>
                {field.value}
              </Text>
            </XStack>
          ))}
      </YStack>
      {onEditProfile && staff.data && (
        <Button intent="outline" onPress={onEditProfile}>
          {translateUi('Quản lý tài khoản')}
        </Button>
      )}
      {identity.type === 'STAFF' && (
        <YStack borderTopWidth={1} borderColor="$operationsBorderThemed" paddingTop={16}>
          <StaffActivity
            embedded
            Feedback={QueryFeedback}
            dependencies={d}
            staffId={identity.id}
            initialView={activityView}
            onTask={onTask}
            selfAccess={{ staffId: identity.id, roleCodes: access.roleCodes }}
            selfShift={shift}
            canReadStaff={false}
            canReadStaffAccess={false}
            canReadActivity={false}
            canReadTasks={hasPermission(access, 'task.task.read')}
            canReadRooms={hasPermission(access, 'property.room.read')}
          />
        </YStack>
      )}
    </YStack>
  );
}
