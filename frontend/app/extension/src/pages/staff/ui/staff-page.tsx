import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ActiveFilters, Badge, CompactChatAvatar, InteractionRow, SearchFilterBar, Text, YStack } from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { staffRosterCollectionQueryOptions, type EmployeeRole } from '@repo/entities/staff';
import { isStaffTaskInProgress } from '@repo/entities/task';
import type { CreateTaskDependencies } from '@repo/features/create-task';
import { translateUi, useUiLanguage } from '@/shared/lib';
import { PageNavigation, QueryFeedback } from '@/widgets/operation-feedback';
import { StaffActivity } from '@/widgets/staff-activity';
import { useTaskCollection } from '@/widgets/task-summary';
import { filterDispatchStaff, dispatchStaffStatus, type StaffFilters } from '../model/filter-staff';
import { StaffFilterDialog } from './staff-filter-dialog';

export interface StaffViewState extends StaffFilters {
  staffPage: number;
  staffSearch: string;
}

export function StaffPage({
  dependencies: d,
  view,
  onViewChange,
  canReadActivity,
  canReadRoom,
  canReadTasks,
  onTask,
}: {
  dependencies: CreateTaskDependencies;
  view: StaffViewState;
  onViewChange: (view: StaffViewState) => void;
  canReadActivity: boolean;
  canReadRoom: boolean;
  canReadTasks: boolean;
  onTask: (id: string) => void;
}) {
  useUiLanguage();
  const [activityStaff, setActivityStaff] = useState<{ id: string; name: string } | null>(null);
  const [staffFilterOpen, setStaffFilterOpen] = useState(false);
  const { staffPage, staffStatus, staffSearch } = view;
  const setStaffPage = (staffPage: number) => onViewChange({ ...view, staffPage });
  const tasks = useTaskCollection(d, canReadTasks);
  const staff = useQuery({ ...staffRosterCollectionQueryOptions(d), refetchInterval: 30_000 });
  const roleLabels: Record<EmployeeRole, string> = {
    manager: translateUi('Quản lý'),
    receptionist: translateUi('Lễ tân'),
    housekeeper: translateUi('Buồng phòng'),
    accountant: translateUi('Kế toán'),
    storekeeper: translateUi('Thủ kho'),
  };
  const staffStatusLabels = {
    ready: translateUi('Sẵn sàng'),
    busy: translateUi('Đang bận'),
    'off-duty': translateUi('Ngoài ca'),
    'on-duty': translateUi('Trong ca'),
    unknown: translateUi('Chưa rõ trạng thái'),
  };
  const activeStaffFilters = Number(view.staffDuty !== 'all') + Number(staffStatus !== 'all');
  const filteredStaff = filterDispatchStaff(
    staff.data ?? [],
    tasks.isSuccess ? tasks.data : undefined,
    view,
    staffSearch,
  );
  const staffPageCount = Math.max(1, Math.ceil(filteredStaff.length / 5));
  const currentStaffPage = Math.min(staffPage, staffPageCount - 1);
  const staffItems = filteredStaff.slice(currentStaffPage * 5, (currentStaffPage + 1) * 5);
  return (
    <YStack gap={0} flexGrow={1} flexShrink={0}>
      <>
        <YStack gap={4} flexGrow={1} flexShrink={0}>
          <YStack marginTop={4}>
            <SearchFilterBar
              value={staffSearch}
              onChange={(staffSearch) => onViewChange({ ...view, staffSearch, staffPage: 0 })}
              searchLabel={translateUi('Tìm tên nhân viên')}
              clearLabel={translateUi('Xóa tìm kiếm nhân viên')}
              filterActionLabel={translateUi('Lọc nhân viên')}
              filterCount={activeStaffFilters}
              filterOpen={staffFilterOpen}
              onFilter={() => setStaffFilterOpen(true)}
            />
          </YStack>
          <ActiveFilters
            label={translateUi('Bộ lọc đang áp dụng')}
            resetLabel={translateUi('Đặt lại')}
            onReset={() => onViewChange({ ...view, staffDuty: 'all', staffStatus: 'all', staffPage: 0 })}
            items={[
              ...(view.staffDuty !== 'all'
                ? [
                    {
                      key: 'duty',
                      label: translateUi(view.staffDuty === 'on-duty' ? 'Trong ca' : 'Ngoài ca'),
                      removeLabel: translateUi('Bỏ lọc ca làm'),
                      onRemove: () => onViewChange({ ...view, staffDuty: 'all', staffStatus: 'all', staffPage: 0 }),
                    },
                  ]
                : []),
              ...(view.staffStatus !== 'all'
                ? [
                    {
                      key: 'availability',
                      label: staffStatusLabels[view.staffStatus],
                      removeLabel: translateUi('Bỏ lọc trạng thái nhân viên'),
                      onRemove: () => onViewChange({ ...view, staffStatus: 'all', staffPage: 0 }),
                    },
                  ]
                : []),
            ]}
          />
          {staff.isSuccess && (staffStatus === 'all' || tasks.isSuccess) && (
            <Text marginTop={4} fontSize={12} color="$operationsTextMutedThemed" role="status">
              {translateUi('{0} kết quả', filteredStaff.length)}
            </Text>
          )}
          {staffFilterOpen && (
            <StaffFilterDialog
              canReadTasks={canReadTasks}
              value={view}
              onClose={() => setStaffFilterOpen(false)}
              onApply={(filters) => {
                onViewChange({ ...view, ...filters, staffPage: 0 });
                setStaffFilterOpen(false);
              }}
            />
          )}
          {staffStatus !== 'all' && (
            <QueryFeedback
              pending={tasks.isPending}
              error={tasks.error}
              loaded={!!tasks.data}
              onRetry={() => void tasks.refetch()}
            />
          )}
          <QueryFeedback
            pending={staff.isPending}
            error={staff.error}
            empty={staff.isSuccess && (staffStatus === 'all' || tasks.isSuccess) && !staffItems.length}
            emptyKind="staff"
            emptyTitle={translateUi('Chưa có nhân viên phù hợp')}
            emptyMessage={translateUi('Thử thay đổi tìm kiếm hoặc bộ lọc để xem nhân viên.')}
            loaded={!!staff.data}
            onRetry={() => void staff.refetch()}
          />
          <YStack gap={0} backgroundColor="$background" borderRadius={8}>
            {staffItems.map((person, index) => {
              const presence = dispatchStaffStatus(person, tasks.isSuccess ? tasks.data : undefined);
              const activeTasks =
                canReadTasks && tasks.isSuccess && person.onDuty
                  ? tasks.data.filter((task) => isStaffTaskInProgress(task, person.id)).length
                  : undefined;
              return (
                <YStack key={person.id}>
                  {index > 0 && (
                    <YStack
                      aria-hidden
                      width="90%"
                      alignSelf="center"
                      height={1}
                      flexShrink={0}
                      backgroundColor="$operationsCardBorderThemed"
                    />
                  )}
                  <InteractionRow
                    width="100%"
                    justifyContent="flex-start"
                    disabled={!canReadActivity}
                    aria-label={translateUi('Xem hoạt động của {0}', person.name)}
                    aria-haspopup="dialog"
                    onPress={() => setActivityStaff({ id: person.id, name: person.name })}
                    minHeight={64}
                    gap={12}
                    alignItems="center"
                  >
                    <CompactChatAvatar name={person.name} size={40} />
                    <YStack flex={1} minWidth={0} gap={2}>
                      <Text fontSize={14} lineHeight={18} fontWeight="700" textAlign="left">
                        {person.name}
                      </Text>
                      <Text textAlign="left" variant="caption" color="$operationsTextMutedThemed">
                        {person.roleCodes.map((role) => roleLabels[role]).join(' · ')}
                      </Text>
                      {activeTasks !== undefined && (
                        <Text textAlign="left" fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                          {activeTasks
                            ? translateUi('Đang phụ trách: {0} công việc', activeTasks)
                            : translateUi('Chưa có việc đang xử lý')}
                        </Text>
                      )}
                    </YStack>
                    <YStack maxWidth="55%" minWidth={0} flexShrink={0}>
                      <YStack minWidth={0} gap={2} alignItems="flex-end">
                        <Badge
                          borderRadius={8}
                          alignSelf="flex-end"
                          paddingHorizontal={8}
                          paddingVertical={4}
                          fontSize={11}
                          lineHeight={16}
                          fontWeight="600"
                          backgroundColor={
                            presence === 'busy'
                              ? '$operationsPendingSurfaceThemed'
                              : presence === 'ready'
                                ? '$operationsSuccessSurfaceThemed'
                                : '$operationsTabSurfaceThemed'
                          }
                          color={
                            presence === 'busy'
                              ? '$operationsWarningTextThemed'
                              : presence === 'ready'
                                ? '$operationsSuccessTextThemed'
                                : '$operationsTextMutedThemed'
                          }
                        >
                          {staffStatusLabels[presence]}
                        </Badge>
                      </YStack>
                    </YStack>
                  </InteractionRow>
                </YStack>
              );
            })}
          </YStack>
          <PageNavigation
            soft
            page={currentStaffPage}
            hasNext={currentStaffPage < staffPageCount - 1}
            busy={staff.isFetching}
            onPage={setStaffPage}
          />
        </YStack>
      </>
      {activityStaff && canReadActivity && (
        <ContentDialog
          title={activityStaff.name}
          closeLabel={translateUi('Đóng')}
          onClose={() => setActivityStaff(null)}
        >
          <StaffActivity
            key={activityStaff.id}
            embedded
            heading={translateUi('Hoạt động')}
            Feedback={QueryFeedback}
            dependencies={d}
            staffId={activityStaff.id}
            canReadStaff={false}
            canReadStaffAccess={false}
            canReadActivity={canReadActivity}
            canReadTasks={canReadTasks}
            canReadRooms={canReadRoom}
            onTask={(id) => {
              setActivityStaff(null);
              onTask(id);
            }}
          />
        </ContentDialog>
      )}
    </YStack>
  );
}
