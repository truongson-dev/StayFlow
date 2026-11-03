import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  OnboardingAnchor,
  Check,
  XStack,
  Field,
  FormPanel,
  Input,
  LoadFailedState,
  Search,
  StatusPill,
  Tabs,
  Text,
  YStack,
} from '@di/ui';
import { CardActionsMenu, SelectField, surfaceStyles as surface } from '@di/ui/desktop.web';
import {
  subscriptionCatalogQueryOptions,
  subscriptionEntitlementGroupLabels,
  paymentQrScopesQueryOptions,
  entitlementCatalogQueryOptions,
  planFeatureCodes,
  type SubscriptionPlan,
} from '@repo/entities/subscription';
import type { HttpClient } from '@repo/shared/api';
import { SubscriptionConfigurator } from '@/widgets/subscription-configurator';
import { SubscriptionPanel } from '@/widgets/subscription-panel';
import { SubscriptionPlanEditor } from '@/widgets/subscription-plan-editor';
import { SubscriptionAssignments } from '@/widgets/subscription-assignments';
import { SubscriptionRequests } from '@/widgets/subscription-requests';
import { useConsoleText } from '@/shared/i18n';
import { OwnerSubscriptions } from './owner-subscriptions';
type Props = {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  actorType: 'OWNER' | 'AGENCY' | 'ADMIN';
  canManageQr: boolean;
  canSelect: boolean;
  /** Owners follow their own requests; an Agency needs the review grant; the Admin activates forwarded ones. */
  canReviewRequests: boolean;
  /** Tour navigation may read the catalog without mounting live quote/selection workflows. */
  guideMode?: boolean;
  accommodationId?: string;
  tab?: string;
  requestId?: string;
  onTabChange?: (tab: string) => void;
};
/** The Owner has its own three-tab page; Agency and Admin keep the catalog, QR, assignment and review tabs. */
export function SubscriptionsPage(props: Props) {
  return props.actorType === 'OWNER' ? <OwnerSubscriptions {...props} /> : <PlatformSubscriptions {...props} />;
}

function PlatformSubscriptions(props: Props) {
  const { t, intl } = useConsoleText();
  const catalog = useQuery(subscriptionCatalogQueryOptions(props.client, props.sessionScope));
  const definitions = useQuery(entitlementCatalogQueryOptions(props.client, props.sessionScope));
  const [tab, setTab] = useState(props.actorType !== 'ADMIN' && props.canSelect ? 'select' : 'catalog');
  const requestedTab =
    props.tab && ['select', 'catalog', 'qr', 'assignments', 'requests'].includes(props.tab) ? props.tab : tab;
  const activeTab =
    props.guideMode ||
    (requestedTab === 'select' && !props.canSelect) ||
    (requestedTab === 'requests' && !props.canReviewRequests) ||
    (requestedTab === 'assignments' && props.actorType !== 'ADMIN')
      ? 'catalog'
      : requestedTab;
  const changeTab = (value: string) => {
    setTab(value);
    props.onTabChange?.(value);
  };
  const [kind, setKind] = useState('COMBO');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState('BUSINESS');
  const [editing, setEditing] = useState<{ plan: SubscriptionPlan | null } | null>(null);
  const admin = props.actorType === 'ADMIN';
  if (catalog.isPending || definitions.isPending) return <Text muted>{t('Đang tải…')}</Text>;
  if (catalog.isError || definitions.isError)
    return (
      <LoadFailedState
        message={t('Chưa tải được danh mục gói.')}
        onRetry={() => {
          void catalog.refetch();
          void definitions.refetch();
        }}
      />
    );
  const money = (n: number) =>
    new Intl.NumberFormat(intl, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(n);
  const price = (p: SubscriptionPlan) =>
    p.propertyLimit === null
      ? t('Theo hợp đồng')
      : p.prices.find((x) => x.months === 1)
        ? money(p.prices.find((x) => x.months === 1)!.amount)
        : t(p.prices.length ? 'Theo kỳ hạn' : 'Chưa đặt giá');
  const rows = catalog.data.filter(
    (p) =>
      p.kind === kind &&
      (p.name + ' ' + p.code).toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')) &&
      (status === 'all' || p.available === (status === 'active')),
  );
  const current = rows.find((p) => p.code === selected) ?? rows[0];
  const features = current ? planFeatureCodes(current, catalog.data) : [];
  if (admin && editing)
    return (
      <SubscriptionPlanEditor
        {...props}
        initial={editing.plan}
        definitions={definitions.data}
        catalog={catalog.data}
        onClose={(saved) => {
          if (saved) {
            setKind(saved.kind);
            setSelected(saved.code);
          }
          setEditing(null);
        }}
      />
    );
  const items = [
    ...(props.canSelect ? [{ value: 'select', label: t('Chọn gói sử dụng') }] : []),
    { value: 'catalog', label: t('Danh mục gói') },
    { value: 'qr', label: t('QR thanh toán') },
    ...(admin ? [{ value: 'assignments', label: t('Khách đang dùng') }] : []),
    ...(props.canReviewRequests ? [{ value: 'requests', label: t('Yêu cầu gói') }] : []),
  ];
  return (
    <YStack gap={20} minWidth={0}>
      <XStack alignItems="center" justifyContent="space-between" gap={16} flexWrap="wrap">
        <Text muted fontSize={14}>
          {t(
            admin
              ? 'Quản lý giá, hạn mức và tính năng của từng gói.'
              : activeTab === 'qr'
                ? 'QR nhận tiền do Admin tổng quản lý.'
                : 'So sánh gói và xem phạm vi tính năng được cung cấp.',
          )}
        </Text>
        {admin && activeTab === 'catalog' && (
          <Button intent="link" onPress={() => setEditing({ plan: null })}>
            {t('+ Tạo mục')}
          </Button>
        )}
      </XStack>
      <OnboardingAnchor id="console:subscription-tabs">
        <Tabs label={t('Gói StayFlow')} items={items} value={activeTab} onChange={changeTab} />
      </OnboardingAnchor>
      {activeTab === 'select' && (
        <SubscriptionConfigurator {...props} catalog={catalog.data} action={admin ? 'apply' : 'preview'} />
      )}
      {activeTab === 'catalog' && (
        <Tabs
          label={t('Loại danh mục')}
          value={kind}
          onChange={setKind}
          items={[
            { value: 'COMBO', label: t('Combo') },
            { value: 'BASE', label: t('Nền bắt buộc') },
            { value: 'FEATURE', label: t('Cụm tính năng') },
            { value: 'CAPACITY', label: t('Mở rộng hạn mức') },
          ]}
        />
      )}
      {activeTab === 'catalog' && (
        <OnboardingAnchor id="console:subscription-catalog">
          <XStack gap={20} alignItems="flex-start" flexWrap="wrap" minWidth={0}>
            <YStack flex={1} flexBasis={560} minWidth={0} gap={16}>
              <div className={surface.toolbarRow}>
                <label className={`${surface.search} ${surface.searchGrow}`}>
                  <Search size={16} color="$muted" />
                  <Input
                    appearance="embedded"
                    aria-label={t('Tìm kiếm theo tên gói')}
                    placeholder={t('Tìm kiếm theo tên gói…')}
                    value={search}
                    onChangeText={setSearch}
                  />
                </label>
                <YStack width={180}>
                  <SelectField
                    accessibilityLabel={t('Trạng thái gói')}
                    value={status}
                    onValueChange={setStatus}
                    options={[
                      { value: 'all', label: t('Tất cả trạng thái') },
                      { value: 'active', label: t('Đang cung cấp') },
                      { value: 'inactive', label: t('Ngừng cấp mới') },
                    ]}
                  />
                </YStack>
              </div>
              <DataTable
                fit
                appearance="flat"
                label={t('Danh mục gói')}
                rows={rows}
                rowKey={(p) => p.code}
                filtered={!!search || status !== 'all'}
                columns={[
                  {
                    key: 'name',
                    title: t('Gói'),
                    width: 140,
                    minWidth: 100,
                    render: (p) => (
                      <Button
                        intent="link"
                        justifyContent="flex-start"
                        aria-pressed={current?.code === p.code}
                        onPress={() => setSelected(p.code)}
                      >
                        <Text color={current?.code === p.code ? '$primary' : '$color'} fontWeight="600">
                          {p.name}
                        </Text>
                      </Button>
                    ),
                  },
                  { key: 'price', title: t('Giá mỗi tháng'), width: 140, minWidth: 100, render: (p) => price(p) },
                  {
                    key: 'limits',
                    title: t(kind === 'FEATURE' ? 'Phạm vi' : 'Hạn mức'),
                    width: 200,
                    minWidth: 140,
                    render: (p) => (
                      <Text fontSize={13} muted>
                        {p.kind === 'FEATURE'
                          ? t('{0} quyền tính năng', p.permissionCodes.length)
                          : p.propertyLimit === null
                            ? t('Theo hợp đồng')
                            : t(
                                '{0} cơ sở · {1} phòng · {2} nhân viên',
                                p.propertyLimit,
                                p.roomLimit ?? 0,
                                p.staffLimit ?? 0,
                              )}
                      </Text>
                    ),
                  },
                  { key: 'version', title: t('Phiên bản'), width: 75, minWidth: 60, render: (p) => 'v' + p.revision },
                  {
                    key: 'status',
                    title: t('Trạng thái'),
                    width: 150,
                    minWidth: 130,
                    render: (p) => (
                      <StatusPill compact tone={p.available ? 'success' : 'neutral'}>
                        {t(p.available ? 'Đang cung cấp' : 'Ngừng cấp mới')}
                      </StatusPill>
                    ),
                  },
                  ...(admin
                    ? [
                        {
                          key: 'actions',
                          title: '',
                          width: 48,
                          minWidth: 36,
                          render: (p: SubscriptionPlan) => (
                            <CardActionsMenu
                              label={t('Thao tác cho {0}', p.name)}
                              options={[{ label: t('Chỉnh sửa'), onSelect: () => setEditing({ plan: p }) }]}
                            />
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            </YStack>
            {current && (
              <YStack width={300} maxWidth="100%">
                <FormPanel
                  gap={20}
                  title={current.name}
                  aside={
                    admin ? (
                      <Button intent="link" onPress={() => setEditing({ plan: current })}>
                        {t('Chỉnh sửa')}
                      </Button>
                    ) : undefined
                  }
                >
                  <Text fontWeight="700" fontSize={22}>
                    {price(current)}
                    {current.propertyLimit !== null && current.prices.some((term) => term.months === 1) && (
                      <Text muted fontSize={13}>
                        {' '}
                        / {t('tháng')}
                      </Text>
                    )}
                  </Text>
                  {current.description && (
                    <Text muted fontSize={13}>
                      {current.description}
                    </Text>
                  )}
                  {current.kind !== 'FEATURE' && (
                    <YStack borderTopWidth={1} borderColor="$borderColor" paddingTop={20} gap={14}>
                      <Text fontWeight="600">{t('Hạn mức dùng chung')}</Text>
                      <XStack gap={12} justifyContent="space-between">
                        {[
                          [current.propertyLimit, 'Cơ sở'],
                          [current.roomLimit, 'Phòng'],
                          [current.staffLimit, 'Nhân viên'],
                        ].map(([value, label]) => (
                          <YStack
                            key={String(label)}
                            flex={1}
                            gap={6}
                            alignItems="center"
                            backgroundColor="$subtle"
                            borderRadius={8}
                            padding={12}
                          >
                            <Text fontSize={22} fontWeight="600">
                              {value ?? '—'}
                            </Text>
                            <Text muted fontSize={12}>
                              {t(String(label))}
                            </Text>
                          </YStack>
                        ))}
                      </XStack>
                    </YStack>
                  )}
                  {current.componentCodes.length > 0 && (
                    <YStack gap={10}>
                      <Text fontWeight="600">{t('Cụm trong combo')}</Text>
                      {current.componentCodes.map((code) => (
                        <Text key={code}>{catalog.data.find((p) => p.code === code)?.name ?? code}</Text>
                      ))}
                    </YStack>
                  )}
                  <YStack borderTopWidth={1} borderColor="$borderColor" paddingTop={20} gap={12}>
                    <Text fontWeight="600">{t('Tính năng của gói')}</Text>
                    {features.length === 0 ? (
                      <Text muted>{t('Chưa cấu hình tính năng.')}</Text>
                    ) : (
                      <>
                        {Array.from(
                          new Set(definitions.data.filter((d) => features.includes(d.code)).map((d) => d.group)),
                        ).map((group) => (
                          <XStack key={group} gap={10} alignItems="center">
                            <Check color="$primary" size={16} />
                            <Text>{t(subscriptionEntitlementGroupLabels[group] ?? group)}</Text>
                          </XStack>
                        ))}
                        <Text muted fontSize={12}>
                          {t('{0} quyền được cấp', features.length)}
                        </Text>
                      </>
                    )}
                    {admin && (
                      <Button intent="link" alignSelf="flex-start" onPress={() => setEditing({ plan: current })}>
                        {t('Xem cấu hình quyền →')}
                      </Button>
                    )}
                  </YStack>
                  <Text muted fontSize={12}>
                    {t('Hạn mức tính tổng trên các cơ sở cùng chủ.')}
                  </Text>
                </FormPanel>
              </YStack>
            )}
          </XStack>
        </OnboardingAnchor>
      )}
      {activeTab === 'qr' && (
        <FormPanel title={t(admin ? 'Tài khoản nhận tiền' : 'QR được cấp')}>
          <Text muted fontSize={13}>
            {t(
              admin
                ? 'Quản lý QR tài khoản tổng và QR cấp cho từng Agency.'
                : 'QR do Admin tổng quản lý. Agency chỉ xem và chia sẻ cho khách hàng.',
            )}
          </Text>
          <QrSelection {...props} />
        </FormPanel>
      )}
      {activeTab === 'assignments' && admin && <SubscriptionAssignments {...props} plans={catalog.data} />}
      {activeTab === 'requests' && props.canReviewRequests && (
        <SubscriptionRequests
          key={props.requestId ?? 'all'}
          {...props}
          plans={catalog.data}
          onShowAll={() => changeTab('requests')}
        />
      )}
    </YStack>
  );
}
function QrSelection(props: Props) {
  const { t } = useConsoleText();
  const scopes = useQuery(paymentQrScopesQueryOptions(props.client, props.sessionScope));
  const [selected, setSelected] = useState('');
  if (scopes.isPending) return <Text muted>{t('Đang tải…')}</Text>;
  if (scopes.isError)
    return <LoadFailedState message={t('Không tải được Agency.')} onRetry={() => void scopes.refetch()} />;
  const options = [
    ...(props.actorType === 'ADMIN' ? [{ value: 'company', label: t('Tài khoản tổng StayFlow') }] : []),
    ...scopes.data.map((s) => ({ value: `agency:${s.id}`, label: s.name })),
  ];
  const value = options.find((o) => o.value === selected)?.value ?? options[0]?.value;
  if (!value) return <Text muted>{t('Chưa có Agency.')}</Text>;
  const target = value === 'company' ? { kind: 'company' as const } : { kind: 'agency' as const, id: value.slice(7) };
  return (
    <YStack gap="$md">
      <Field label={t('QR của')}>
        <SelectField accessibilityLabel={t('QR của')} value={value} options={options} onValueChange={setSelected} />
      </Field>
      <SubscriptionPanel
        key={value}
        {...props}
        target={target}
        canManage={props.actorType === 'ADMIN' && props.canManageQr}
      />
    </YStack>
  );
}
