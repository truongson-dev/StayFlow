import type { ScrollView } from 'react-native';
import { FormScrollView } from '../../../shared/mobile-ui';
import { Pagination } from '@di/ui/pager.native';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  OnboardingAnchor,
  ToastNotice,
  Button,
  Card,
  SearchFilterBar,
  ControlDensityProvider,
  InteractionRow,
  Check,
  ChevronDown,
  ChevronRight,
  LoadFailedState,
  LoadingSkeleton,
  MobileSubHeader,
  Plus,
  RefreshCw,
  Stack,
  StatusPill,
  Text,
  UserRound,
  XStack,
} from '../../../shared/mobile-ui';
import { staffListQueryOptions, type Staff } from '@repo/entities/staff';
import type { CreateStaffDependencies } from '@repo/features/create-staff';
import { personInitials } from '@repo/shared/lib';
import { developmentPreviewEnabled, mobileListCardFrame, useMobileIconFrame, useMobileText } from '../../../shared/lib';
import { MobileEmptyCard } from '../../../widgets/mobile-empty-card';
import { MobileListTabs } from '../../../widgets/mobile-list-tabs';
import { developmentStaffPage } from '../lib/staff-preview';

export function StaffPage({
  dependencies,
  onOpen,
  onCreate,
}: {
  dependencies: CreateStaffDependencies;
  onOpen: (staff: Staff) => void;
  onCreate?: () => void;
}) {
  const { t, errorText } = useMobileText();
  const [searchFieldOpen, setSearchFieldOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [searchField, setSearchField] = useState<'name' | 'email'>('name');
  const [page, setPage] = useState(0);
  const listScroll = useRef<ScrollView>(null);
  const [active, setActive] = useState<boolean | undefined>(undefined);
  const { darkFrame: avatarDarkFrame } = useMobileIconFrame();
  useEffect(() => {
    listScroll.current?.scrollTo({ y: 0, animated: false });
  }, [page, search, searchField, active]);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelSearch = () => {
    clearTimeout(searchTimer.current);
    searchTimer.current = undefined;
  };
  useEffect(
    () => () => {
      clearTimeout(searchTimer.current);
    },
    [],
  );
  const applySearch = (value: string) => {
    cancelSearch();
    setPage(0);
    setSearch(value.trim());
  };
  const changeSearch = (value: string) => {
    setDraft(value);
    cancelSearch();
    if (!value.trim()) applySearch('');
    else searchTimer.current = setTimeout(() => applySearch(value), 300);
  };
  const { client, sessionScope, accommodationId } = dependencies;
  const listInput = {
    page,
    size: 20,
    [searchField]: search || undefined,
    active,
  };
  const query = useQuery(staffListQueryOptions(client, sessionScope, accommodationId, listInput));
  const previewData =
    developmentPreviewEnabled && query.isSuccess && query.data.items.length === 0
      ? developmentStaffPage(accommodationId, listInput)
      : undefined;
  const data = previewData ?? query.data;
  const filtered = Boolean(search || active !== undefined || searchField !== 'name');
  const searchFieldOptions = [
    { value: 'name', label: t('Tên') },
    { value: 'email', label: t('Email') },
  ] as const;
  const statusTabs = [
    { value: 'all', label: t('Tất cả') },
    { value: 'active', label: t('Hoạt động') },
    { value: 'inactive', label: t('Tạm ngưng') },
  ] as const;
  return (
    <ControlDensityProvider density="comfortable">
      <Stack flex={1} minHeight={0} gap={0} backgroundColor="$surfaceWhiteThemed">
        <Stack flexShrink={0} backgroundColor="$primary">
          <Stack paddingTop={6} paddingHorizontal="$lg">
            <MobileSubHeader
              presentation="primary"
              title={t('Nhân viên')}
              headingLevel={1}
              titleFontWeight="bold"
              titleFontSize={20}
              titleLineHeight={26}
              action={
                <XStack alignItems="center" gap={2}>
                  {!(query.isError && !query.data) && (
                    <Button
                      iconOnly
                      intent="ghost"
                      width={44}
                      minWidth={44}
                      height={44}
                      borderRadius="$circle"
                      disabled={query.isFetching}
                      accessibilityLabel={t('Làm mới')}
                      onPress={() => void query.refetch()}
                    >
                      <RefreshCw size={20} color="$surfaceWhite" />
                    </Button>
                  )}
                  {onCreate && (
                    <Button
                      iconOnly
                      intent="ghost"
                      width={44}
                      minWidth={44}
                      height={44}
                      borderRadius="$circle"
                      accessibilityLabel={t('Thêm nhân viên')}
                      onPress={onCreate}
                    >
                      <Plus size={22} color="$surfaceWhite" />
                    </Button>
                  )}
                </XStack>
              }
            />

            <Stack position="relative" zIndex={searchFieldOpen ? 30 : 0} paddingBottom={4}>
              <OnboardingAnchor id="mobile:staff-search">
                <Stack paddingTop={8} position="relative">
                  <XStack gap={8} alignItems="center">
                    <Stack flex={1} minWidth={0}>
                      <SearchFilterBar
                        appearance="quiet"
                        value={draft}
                        onChange={changeSearch}
                        searchLabel={searchField === 'email' ? t('Tìm theo email…') : t('Tìm theo tên…')}
                        clearLabel={t('Xóa tìm kiếm')}
                        submitLabel={t('Tìm kiếm nhân viên')}
                        onSubmit={() => applySearch(draft)}
                        inputProps={{
                          accessibilityLabel: searchField === 'email' ? t('Email nhân viên') : t('Tên nhân viên'),
                          keyboardType: searchField === 'email' ? 'email-address' : 'default',
                          autoCapitalize: searchField === 'email' ? 'none' : 'words',
                        }}
                      />
                    </Stack>
                    <Button
                      flexShrink={0}
                      minWidth={82}
                      height={36}
                      minHeight={36}
                      paddingHorizontal={12}
                      borderRadius="$circle"
                      intent="outline"
                      backgroundColor="$surfaceWhiteThemed"
                      borderWidth={0}
                      fontSize={13}
                      accessibilityLabel={t('Chọn trường tìm kiếm')}
                      accessibilityState={{ expanded: searchFieldOpen }}
                      onPress={() => setSearchFieldOpen((open) => !open)}
                    >
                      <XStack alignItems="center" gap={5}>
                        <Text fontSize={13} lineHeight={18} fontWeight="600" color="$actionTextThemed">
                          {searchField === 'email' ? t('Email') : t('Tên')}
                        </Text>
                        <ChevronDown size={15} strokeWidth={2.25} color="$actionTextThemed" />
                      </XStack>
                    </Button>
                  </XStack>
                  {searchFieldOpen && (
                    <Stack
                      position="absolute"
                      top={48}
                      right={0}
                      width={132}
                      padding={6}
                      gap={2}
                      borderRadius={14}
                      borderWidth={1}
                      borderColor="$operationsBorderThemed"
                      backgroundColor="$surfaceWhiteThemed"
                      shadowColor="$shadowColor"
                      shadowOpacity={0.12}
                      shadowOffset={{ width: 0, height: 5 }}
                      shadowRadius={12}
                      elevation={6}
                      zIndex={20}
                    >
                      {searchFieldOptions.map((item) => {
                        const selected = searchField === item.value;
                        return (
                          <Button
                            key={item.value}
                            height={42}
                            minHeight={42}
                            paddingHorizontal={10}
                            borderRadius={10}
                            borderWidth={0}
                            intent={selected ? 'secondary' : 'ghost'}
                            accessibilityState={{ selected }}
                            onPress={() => {
                              setSearchField(item.value);
                              applySearch('');
                              setDraft('');
                              setSearchFieldOpen(false);
                            }}
                          >
                            <Text flex={1} textAlign="left" fontSize={14} lineHeight={20} color="$mobileTextPrimary">
                              {item.label}
                            </Text>
                            {selected && <Check size={16} strokeWidth={2.25} color="$mobileActionLink" />}
                          </Button>
                        );
                      })}
                    </Stack>
                  )}
                </Stack>
              </OnboardingAnchor>
            </Stack>
          </Stack>

          <MobileListTabs
            label={t('Nhân viên')}
            value={active === true ? 'active' : active === false ? 'inactive' : 'all'}
            appearance="liquid"
            onPrimary
            onChange={(value) => {
              setSearchFieldOpen(false);
              setPage(0);
              setActive(value === 'active' ? true : value === 'inactive' ? false : undefined);
            }}
            items={statusTabs}
          />
        </Stack>
        <FormScrollView
          ref={listScroll}
          style={{ flex: 1, backgroundColor: '$surfaceWhiteThemed' }}
          contentContainerStyle={{ paddingBottom: 48, backgroundColor: '$surfaceWhiteThemed' }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <Stack paddingHorizontal="$lg" paddingTop={16} gap={10}>
            {query.isPending && <LoadingSkeleton rows={4} />}
            {query.isError && (
              <ToastNotice tone="error" eventKey={query.error}>
                {errorText(query.error)}
              </ToastNotice>
            )}
            {query.isError && !query.data && (
              <LoadFailedState message={t('Chưa tải được danh sách nhân viên.')} onRetry={() => void query.refetch()} />
            )}
            {data?.items.length === 0 && (
              <MobileEmptyCard
                icon={<UserRound size={22} color="$actionTextThemed" />}
                title={filtered ? t('Không tìm thấy nhân viên phù hợp.') : t('Chưa có nhân viên.')}
                hint={
                  filtered
                    ? t('Thử đổi từ khóa hoặc bộ lọc để xem kết quả khác.')
                    : t('Nhân viên mới sẽ hiển thị tại đây sau khi được thêm.')
                }
              />
            )}
            {data?.items.map((staff) => (
              <Card key={staff.id} overflow="hidden" {...mobileListCardFrame}>
                <InteractionRow
                  minHeight={74}
                  padding={14}
                  borderWidth={0}
                  borderRadius={16}
                  backgroundColor="transparent"
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    '{0}, {1}, {2}. Xem nhân viên',
                    staff.name,
                    staff.email,
                    staff.active ? t('Hoạt động') : t('Tạm ngưng'),
                  )}
                  onPress={() => onOpen(staff)}
                  pressStyle={{ backgroundColor: '$operationsSurfaceSubtleThemed' }}
                >
                  <XStack flex={1} minWidth={0} gap={12} alignItems="center">
                    <Stack
                      width={44}
                      height={44}
                      flexShrink={0}
                      borderRadius="$circle"
                      backgroundColor="$mobileIconSurface"
                      alignItems="center"
                      justifyContent="center"
                      $theme-dark={avatarDarkFrame}
                    >
                      <Text fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileActionLink">
                        {personInitials(staff.name)}
                      </Text>
                    </Stack>
                    <Stack flex={1} minWidth={0} gap={3}>
                      <Text
                        fontSize={15}
                        lineHeight={20}
                        fontWeight="bold"
                        color="$mobileTextPrimary"
                        numberOfLines={1}
                      >
                        {staff.name}
                      </Text>
                      <Text fontSize={13} lineHeight={19} color="$mobileTextSecondary" numberOfLines={1}>
                        {staff.email}
                      </Text>
                    </Stack>
                    <StatusPill compact tone={staff.active ? 'success' : 'neutral'}>
                      {staff.active ? t('Hoạt động') : t('Tạm ngưng')}
                    </StatusPill>
                    <ChevronRight size={18} strokeWidth={2} color="$mobileTextSecondary" />
                  </XStack>
                </InteractionRow>
              </Card>
            ))}
            {data && (
              <Stack paddingTop={4}>
                <Pagination page={page} hasNext={data.hasNext} disabled={query.isFetching} onPage={setPage} />
              </Stack>
            )}
          </Stack>
        </FormScrollView>
      </Stack>
    </ControlDensityProvider>
  );
}
