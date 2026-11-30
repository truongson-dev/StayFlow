import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building,
  Button,
  Check,
  Info,
  Layers,
  LoadFailedState,
  Package,
  SlidersHorizontal,
  StatusPill,
  Text,
  XStack,
  YStack,
} from '@di/ui';
import { accommodationCollectionQueryOptions, type Accommodation } from '@repo/entities/property';
import {
  subscriptionCapacityRows,
  subscriptionComposition,
  subscriptionConfigurationQueryOptions,
  subscriptionDaysLeft,
  subscriptionLineMessage,
  subscriptionOptionLines,
  subscriptionPlanLabel,
  type CapacityRow,
  type OwnerSubscription as Subscription,
  type SubscriptionPlan,
  type SubscriptionUsage,
} from '@repo/entities/subscription';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { formatDate, formatDateTime } from '@/shared/lib';

type Props = {
  client: HttpClient;
  sessionScope: string;
  plans: SubscriptionPlan[];
  /** Opens where the Owner picks, renews or changes the plan. */
  onChangePlan: () => void;
};

/** The Owner's plan as it stands: its term, what it includes, how much of it is used and which hotels it covers. */
export function OwnerSubscription(props: Props) {
  const { t } = useConsoleText();
  const hotels = useQuery(accommodationCollectionQueryOptions(props.client, props.sessionScope));
  const hotelIds = hotels.data?.map((hotel) => hotel.id) ?? [];
  const configuration = useQuery({
    ...subscriptionConfigurationQueryOptions(props.client, props.sessionScope, hotelIds),
    enabled: hotelIds.length > 0,
  });
  if (hotels.isPending || (hotelIds.length > 0 && configuration.isPending)) return <Text muted>{t('Đang tải…')}</Text>;
  if (hotels.isError || configuration.isError)
    return (
      <LoadFailedState
        message={t('Chưa tải được gói đang dùng.')}
        onRetry={() => {
          void hotels.refetch();
          void configuration.refetch();
        }}
      />
    );
  const subscriptions = configuration.data?.subscriptions ?? [];
  const usage = configuration.data?.usage ?? [];
  const uncovered = hotels.data.filter((hotel) => !subscriptions.some((s) => s.accommodationIds.includes(hotel.id)));
  return (
    <YStack gap={20} minWidth={0}>
      {subscriptions.length === 0 && (
        <Panel>
          <Text muted>{t('Chưa có gói sử dụng. Vào Chọn gói để gửi yêu cầu qua Agency.')}</Text>
          <Button alignSelf="flex-start" onPress={props.onChangePlan}>
            {t('Chọn gói')}
          </Button>
        </Panel>
      )}
      {subscriptions.map((subscription) => (
        <SubscriptionSections
          key={subscription.id}
          subscription={subscription}
          plans={props.plans}
          hotels={hotels.data}
          usage={usage.filter((u) => subscription.accommodationIds.includes(u.accommodationId))}
          uncovered={uncovered}
          onChangePlan={props.onChangePlan}
        />
      ))}
      {subscriptions.length === 0 && uncovered.length > 0 && <UncoveredNote hotels={uncovered} />}
    </YStack>
  );
}

function SubscriptionSections({
  subscription,
  plans,
  hotels,
  usage,
  uncovered,
  onChangePlan,
}: {
  subscription: Subscription;
  plans: SubscriptionPlan[];
  hotels: Accommodation[];
  usage: SubscriptionUsage[];
  uncovered: Accommodation[];
  onChangePlan: () => void;
}) {
  const { t, message } = useConsoleText();
  const plan = plans.find((p) => p.code === subscription.planCode);
  const rows = subscriptionCapacityRows(subscription, plan, usage);
  const features = subscriptionComposition(subscription, plans);
  return (
    <>
      <PlanPanel subscription={subscription} plans={plans} onChangePlan={onChangePlan} />
      <Panel icon={<SlidersHorizontal size={20} color="$primary" />} title={t('Hạn mức dùng chung')}>
        <CapacityTable rows={rows} />
        <Text muted fontSize={13}>
          {t('Hạn mức tính tổng trên các cơ sở cùng chủ.')}
        </Text>
      </Panel>
      <Panel icon={<Building size={20} color="$primary" />} title={t('Cơ sở thuộc gói')}>
        <HotelTable subscription={subscription} hotels={hotels} usage={usage} />
        {uncovered.length > 0 && <UncoveredNote hotels={uncovered} />}
      </Panel>
      {features.length > 0 && (
        <Panel icon={<Layers size={20} color="$primary" />} title={t('Tính năng trong gói')}>
          <Chips names={features.map((feature) => message({ key: '{0}', values: [feature.name] }))} />
        </Panel>
      )}
    </>
  );
}

function PlanPanel({
  subscription,
  plans,
  onChangePlan,
}: {
  subscription: Subscription;
  plans: SubscriptionPlan[];
  onChangePlan: () => void;
}) {
  const { t, intl, message } = useConsoleText();
  const expired = Date.parse(subscription.expiresAt) <= Date.now();
  const daysLeft = subscriptionDaysLeft(subscription.expiresAt, Date.now());
  const expiresAt = formatDateTime(subscription.expiresAt, intl);
  const lines = subscriptionOptionLines(subscription, plans);
  const facts: [string, string][] = [
    [t('Thời hạn'), `${formatDate(subscription.startsAt, intl)} – ${formatDate(subscription.expiresAt, intl)}`],
    [t('Hết hạn lúc'), expired ? expiresAt : `${expiresAt} (${t('còn {0} ngày', daysLeft)})`],
    [t('Thời lượng'), t('{0} tháng', subscription.months)],
    ...(subscription.agreedAmount === null
      ? []
      : [
          [
            t('Số tiền thỏa thuận'),
            new Intl.NumberFormat(intl, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(
              subscription.agreedAmount,
            ),
          ] as [string, string],
        ]),
  ];
  return (
    <Panel
      icon={<Package size={20} color="$primary" />}
      title={message(subscriptionPlanLabel(subscription.planCode, plans))}
      titleSize={22}
      titleAside={
        <StatusPill compact tone={expired ? 'danger' : 'success'}>
          {expired ? t('Đã hết hạn lúc {0}', expiresAt) : t('Đang dùng')}
        </StatusPill>
      }
      aside={<Button onPress={onChangePlan}>{t('Đổi hoặc gia hạn gói')}</Button>}
    >
      <XStack
        role="group"
        aria-label={t('Gói thuê bao của tôi')}
        flexWrap="wrap"
        borderTopWidth={1}
        borderColor="$borderColor"
        paddingTop={16}
        gap={16}
      >
        {facts.map(([label, value], index) => (
          <YStack
            key={label}
            flex={1}
            flexBasis={170}
            minWidth={0}
            gap={4}
            paddingLeft={index === 0 ? 0 : 16}
            borderLeftWidth={index === 0 ? 0 : 1}
            borderColor="$borderColor"
            $compact={{ paddingLeft: 0, borderLeftWidth: 0, flexBasis: '100%' }}
          >
            <Text muted fontSize={13}>
              {label}
            </Text>
            <Text fontWeight="600" fontSize={16}>
              {value}
            </Text>
          </YStack>
        ))}
      </XStack>
      {lines.length > 0 && (
        <XStack gap={12} alignItems="center" flexWrap="wrap">
          <Text muted fontSize={14}>
            {t('Mua thêm')}
          </Text>
          <Chips names={lines.map((line) => message(subscriptionLineMessage(line)))} />
        </XStack>
      )}
    </Panel>
  );
}

function Panel({
  icon,
  title,
  titleSize = 20,
  titleAside,
  aside,
  children,
}: {
  icon?: ReactNode;
  title?: string;
  titleSize?: number;
  /** Sits beside the title, vertically centred with it. */
  titleAside?: ReactNode;
  /** Sits at the far end of the header. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <YStack
      borderWidth={1}
      borderColor="$borderColor"
      borderRadius={12}
      padding={20}
      gap={16}
      minWidth={0}
      backgroundColor="$background"
    >
      {title && (
        <XStack alignItems="center" justifyContent="space-between" gap={16} flexWrap="wrap" minWidth={0}>
          <XStack alignItems="center" gap={14} flexShrink={1} minWidth={0}>
            <YStack
              width={40}
              height={40}
              borderRadius={10}
              alignItems="center"
              justifyContent="center"
              backgroundColor="$pale"
              flexShrink={0}
            >
              {icon}
            </YStack>
            <Text role="heading" fontSize={titleSize} fontWeight="700" flexShrink={1}>
              {title}
            </Text>
            {/* The pill aligns itself to the top of its row, so a wrapper is what centres it with the title. */}
            {titleAside && <YStack flexShrink={0}>{titleAside}</YStack>}
          </XStack>
          {aside}
        </XStack>
      )}
      {children}
    </YStack>
  );
}

function Chips({ names }: { names: string[] }) {
  return (
    <XStack gap={8} flexWrap="wrap" alignItems="center" minWidth={0}>
      {names.map((name) => (
        <XStack
          key={name}
          alignItems="center"
          gap={8}
          height={32}
          paddingHorizontal={12}
          borderRadius={16}
          backgroundColor="$pale"
          maxWidth="100%"
        >
          <Check size={14} color="$primary" />
          <Text fontSize={14} flexShrink={1}>
            {name}
          </Text>
        </XStack>
      ))}
    </XStack>
  );
}

const numberCell = { width: 72, alignItems: 'flex-end' } as const;

function CapacityTable({ rows }: { rows: CapacityRow[] }) {
  const { t, intl } = useConsoleText();
  const count = new Intl.NumberFormat(intl);
  return (
    <YStack role="table" aria-label={t('Hạn mức dùng chung')} minWidth={0}>
      <XStack role="row" gap={16} paddingVertical={8} borderBottomWidth={1} borderColor="$borderColor">
        <Text role="columnheader" flex={1} flexBasis={90} muted fontSize={13}>
          {t('Hạng mục')}
        </Text>
        <Text role="columnheader" {...numberCell} muted fontSize={13} textAlign="right">
          {t('Đang dùng')}
        </Text>
        <YStack flex={2} flexBasis={90} minWidth={40} $compact={{ display: 'none' }} />
        <Text role="columnheader" {...numberCell} muted fontSize={13} textAlign="right">
          {t('Hạn mức')}
        </Text>
        <Text role="columnheader" {...numberCell} muted fontSize={13} textAlign="right">
          {t('Còn lại')}
        </Text>
      </XStack>
      {rows.map((row) => (
        <XStack
          key={row.code}
          role="row"
          gap={16}
          alignItems="center"
          minHeight={40}
          borderBottomWidth={1}
          borderColor="$borderColor"
        >
          <Text role="rowheader" flex={1} flexBasis={90}>
            {t(row.label)}
          </Text>
          <Text role="cell" {...numberCell} textAlign="right">
            {count.format(row.used)}
          </Text>
          <YStack flex={2} flexBasis={90} minWidth={40} $compact={{ display: 'none' }}>
            {row.ratio !== null && (
              <YStack height={8} borderRadius={4} backgroundColor="$subtle" overflow="hidden" aria-hidden>
                <YStack
                  height={8}
                  borderRadius={4}
                  width={`${Math.round(row.ratio * 100)}%`}
                  backgroundColor={row.full ? '$desktopCautionBorder' : '$primary'}
                />
              </YStack>
            )}
          </YStack>
          <Text role="cell" {...numberCell} textAlign="right">
            {row.limit === null ? '—' : count.format(row.limit)}
          </Text>
          <Text role="cell" {...numberCell} textAlign="right">
            {row.remaining === null ? '—' : count.format(row.remaining)}
          </Text>
        </XStack>
      ))}
    </YStack>
  );
}

function HotelTable({
  subscription,
  hotels,
  usage,
}: {
  subscription: Subscription;
  hotels: Accommodation[];
  usage: SubscriptionUsage[];
}) {
  const { t, intl } = useConsoleText();
  const count = new Intl.NumberFormat(intl);
  return (
    <YStack role="table" aria-label={t('Cơ sở thuộc gói')} minWidth={0}>
      <XStack role="row" gap={16} paddingVertical={8} borderBottomWidth={1} borderColor="$borderColor">
        <Text role="columnheader" flex={1} flexBasis={140} muted fontSize={13}>
          {t('Cơ sở')}
        </Text>
        <Text role="columnheader" {...numberCell} muted fontSize={13} textAlign="right">
          {t('Phòng')}
        </Text>
        <Text role="columnheader" width={96} muted fontSize={13} textAlign="right">
          {t('Nhân viên')}
        </Text>
      </XStack>
      {subscription.accommodationIds.map((id) => {
        const used = usage.find((u) => u.accommodationId === id);
        return (
          <XStack
            key={id}
            role="row"
            gap={16}
            alignItems="center"
            minHeight={44}
            borderBottomWidth={1}
            borderColor="$borderColor"
          >
            <XStack role="rowheader" flex={1} flexBasis={140} alignItems="center" gap={12} minWidth={0}>
              <Building size={16} color="$primary" />
              <Text flexShrink={1}>
                {hotels.find((hotel) => hotel.id === id)?.name ?? t('Cơ sở không còn khả dụng')}
              </Text>
            </XStack>
            <Text role="cell" {...numberCell} textAlign="right">
              {used ? count.format(used.rooms) : '—'}
            </Text>
            <Text role="cell" width={96} textAlign="right">
              {used ? count.format(used.staff) : '—'}
            </Text>
          </XStack>
        );
      })}
    </YStack>
  );
}

function UncoveredNote({ hotels }: { hotels: Accommodation[] }) {
  const { t } = useConsoleText();
  return (
    <XStack role="note" gap={12} alignItems="center" padding={12} borderRadius={8} backgroundColor="$subtle">
      <Info size={18} color="$muted" />
      <Text flex={1} muted fontSize={14}>
        {t(
          'Cơ sở chưa được gán gói: {0}. Liên hệ Agency hoặc StayFlow để được hỗ trợ về gói.',
          hotels.map((hotel) => hotel.name).join(', '),
        )}
      </Text>
    </XStack>
  );
}
