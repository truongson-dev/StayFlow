import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Checkbox,
  Clock,
  Field,
  FieldGroup,
  Form,
  FormPanel,
  InfoCallout,
  Label,
  LoadFailedState,
  StageSteps,
  RadioCard,
  StatusPill,
  SvgAsset,
  Text,
  ToastNotice,
  XStack,
  YStack,
  requestSentAsset,
  useForm,
} from '@di/ui';
import { DesktopOverlay, SelectField, StepperField } from '@di/ui/desktop.web';
import { accommodationCollectionQueryOptions, type Accommodation } from '@repo/entities/property';
import {
  subscriptionConfigurationQueryOptions,
  capacityItems,
  subscriptionLineMessage,
  initialCapacityQuantities,
  subscriptionUsageTotals,
  type SubscriptionUsage,
  subscriptionMonthsSchema,
  type SubscriptionQuote,
  selectablePlans,
  startingPlanChoice,
  startingCustomPlanChoice,
  togglePlanFeature,
  subscriptionCatalogQueryOptions,
  subscriptionRequestStepLabels,
  type OwnerSubscription,
  type SubscriptionPlan,
} from '@repo/entities/subscription';
import {
  subscriptionQuoteQueryOptions,
  subscriptionPurchaseQuoteMutationOptions,
  subscriptionCapacityError,
  selectSubscriptionMutationOptions,
  submitSubscriptionRequestMutationOptions,
  subscriptionSelectionFieldErrors,
  subscriptionSelectionServerField,
  subscriptionSelectionFieldOrder,
  type SubscriptionSelection,
} from '@repo/features/manage-subscription';
import type { HttpClient } from '@repo/shared/api';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime, requestError, serverFieldError } from '@/shared/lib';
import { ConfirmationDialog } from '@/shared/ui';

type Props = {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  catalog: SubscriptionPlan[];
  accommodationId?: string;
  /**
   * `apply`: the platform Admin saves directly. `request`: the Owner's "Chốt gói" sends a request to the managing
   * Agency. `preview`: the Agency compares prices only; it reviews Owner requests in the requests tab.
   */
  action: 'apply' | 'request' | 'preview';
  /** The Owner already has a request in review: "Chốt gói" is replaced by a way to follow it. */
  requestOpen?: boolean;
  onViewRequests?: () => void;
};

export function SubscriptionConfigurator(props: Props) {
  const { t } = useConsoleText();
  const hotels = useQuery(accommodationCollectionQueryOptions(props.client, props.sessionScope));
  const [propertyId, setPropertyId] = useState(props.accommodationId ?? '');
  const active = propertyId || hotels.data?.[0]?.id || '';
  const scopedCatalog = useQuery({
    ...subscriptionCatalogQueryOptions(props.client, props.sessionScope, active),
    enabled: !!active,
  });
  const ownerHotels =
    hotels.data?.filter((hotel) => hotel.ownerId === hotels.data?.find((h) => h.id === active)?.ownerId) ?? [];
  const subscriptions = useQuery({
    ...subscriptionConfigurationQueryOptions(
      props.client,
      props.sessionScope,
      ownerHotels.map((h) => h.id),
    ),
    enabled: ownerHotels.length > 0,
  });
  if (hotels.isPending) return <Text muted>{t('Đang tải…')}</Text>;
  if (hotels.isError)
    return <LoadFailedState message={t('Chưa tải được cơ sở.')} onRetry={() => void hotels.refetch()} />;
  const property = hotels.data.find((h) => h.id === active);
  // A plan belongs to the Owner and covers its hotels up to the plan's limit, so a hotel it does not cover yet still
  // sees the Owner's one subscription.
  const existing = subscriptions.data?.subscriptions.find((s) => s.ownerId === property?.ownerId);
  return (
    <YStack gap={20} minWidth={0}>
      <Field label={t('Cơ sở sử dụng')}>
        <SelectField
          appearance="popover"
          accessibilityLabel={t('Cơ sở sử dụng')}
          value={active}
          onValueChange={setPropertyId}
          options={hotels.data.map((h) => ({ value: h.id, label: h.name }))}
        />
      </Field>
      {!property ? (
        <Text muted>{t('Tạo cơ sở trước khi chọn gói sử dụng.')}</Text>
      ) : subscriptions.isPending || scopedCatalog.isPending ? (
        <Text muted>{t('Đang tải gói đang dùng…')}</Text>
      ) : subscriptions.isError || scopedCatalog.isError ? (
        <LoadFailedState
          message={t('Không thể quản lý toàn bộ cơ sở thuộc gói này.')}
          onRetry={() => {
            void subscriptions.refetch();
            void scopedCatalog.refetch();
          }}
        />
      ) : (
        <Configuration
          key={active}
          {...props}
          catalog={scopedCatalog.data}
          property={property}
          hotels={hotels.data}
          existing={existing}
          usage={subscriptions.data.usage}
        />
      )}
    </YStack>
  );
}

function Configuration(
  props: Props & {
    property: Accommodation;
    hotels: Accommodation[];
    existing?: OwnerSubscription;
    usage: SubscriptionUsage[];
  },
) {
  const { t, intl, message } = useConsoleText();
  const queryClient = useQueryClient();
  const context = { ...props, queryClient };
  const [revision, setRevision] = useState({
    id: props.existing?.id ?? null,
    revision: props.existing?.revision ?? null,
  });
  // A custom purchase keeps its chosen clusters/blocks; opening the form only fills any usage shortfall.
  const [coverage, setCoverage] = useState(coverageOf(props.existing, props.property.id));
  const selectedUsage = props.usage.filter((u) => coverage.includes(u.accommodationId));
  const suggested = initialCapacityQuantities(props.catalog, selectedUsage);
  const start =
    props.action === 'request'
      ? startingCustomPlanChoice(props.catalog, props.existing, selectedUsage)
      : {
          ...startingPlanChoice(props.catalog, props.existing),
          optionQuantities: props.existing?.optionQuantities ?? suggested,
        };
  const [planCode, setPlanCode] = useState(start.planCode);
  const [quantities, setQuantities] = useState<Record<string, number>>(start.optionQuantities);
  const [options, setOptions] = useState([
    ...new Set([...start.optionCodes, ...(start.planCode === 'BASE' ? Object.keys(start.optionQuantities) : [])]),
  ]);
  const [months, setMonths] = useState<1 | 3 | 6 | 12>(subscriptionMonthsSchema.parse(props.existing?.months ?? 1));
  const [applied, setApplied] = useState(false);
  // The request just sent, kept for the confirmation dialog until it is closed.
  const [sent, setSent] = useState<{ label: string; months: number; amount: number } | null>(null);
  const [priceNotice, setPriceNotice] = useState(false);
  // The Owner's "Chốt gói" on a purchase that replaces the current plan first asks for a second look.
  const [confirming, setConfirming] = useState<{ quote: SubscriptionQuote; selection: SubscriptionSelection } | null>(
    null,
  );
  const check = useMutation(subscriptionPurchaseQuoteMutationOptions(context));
  const apply = useMutation(selectSubscriptionMutationOptions(context));
  const submit = useMutation(submitSubscriptionRequestMutationOptions(context));
  const reload = useMutation({
    mutationFn: () =>
      queryClient.fetchQuery(
        subscriptionConfigurationQueryOptions(
          props.client,
          props.sessionScope,
          props.hotels.filter((h) => h.ownerId === props.property.ownerId).map((h) => h.id),
        ),
      ),
    onSuccess: (configuration) => {
      const current = configuration.subscriptions.find(
        (subscription) => subscription.ownerId === props.property.ownerId,
      );
      setRevision({ id: current?.id ?? null, revision: current?.revision ?? null });
      const usage = configuration.usage.filter((u) =>
        coverageOf(current, props.property.id).includes(u.accommodationId),
      );
      const restart =
        props.action === 'request'
          ? startingCustomPlanChoice(props.catalog, current, usage)
          : {
              ...startingPlanChoice(props.catalog, current),
              optionQuantities: current?.optionQuantities ?? initialCapacityQuantities(props.catalog, usage),
            };
      setQuantities(restart.optionQuantities);
      setPlanCode(restart.planCode);
      setOptions([
        ...new Set([
          ...restart.optionCodes,
          ...(restart.planCode === 'BASE' ? Object.keys(restart.optionQuantities) : []),
        ]),
      ]);
      setCoverage(coverageOf(current, props.property.id));
      setMonths(subscriptionMonthsSchema.parse(current?.months ?? 1));
      reset();
    },
  });
  const busy = check.isPending || apply.isPending || submit.isPending || reload.isPending;
  const reset = () => {
    check.reset();
    apply.reset();
    submit.reset();
    reload.reset();
    setApplied(false);
    setSent(null);
    setPriceNotice(false);
    setConfirming(null);
  };
  const money = (amount: number) =>
    new Intl.NumberFormat(intl, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount);
  const base = props.catalog.find((p) => p.kind === 'BASE');
  const selectedPlan = props.catalog.find((p) => p.code === planCode);
  const hasRemoved =
    selectedPlan?.kind === 'COMBO' && selectedPlan.componentCodes.some((code) => !options.includes(code));
  const planLabel = hasRemoved || planCode === 'BASE' ? t('Tùy chỉnh') : (selectedPlan?.name ?? '');
  const payload: SubscriptionSelection = {
    subscriptionId: revision.id,
    expectedRevision: revision.revision,
    // No plan chosen yet is sent as the empty code, which the press reports on the plan field instead of requesting.
    planCode: planCode ?? '',
    optionCodes: options,
    optionQuantities: Object.fromEntries(Object.entries(quantities).filter(([code]) => options.includes(code))),
    accommodationIds: coverage,
    months,
  };
  const quoteOptions = subscriptionQuoteQueryOptions(
    context,
    payload,
    props.catalog
      .map((p) => p.versionId)
      .sort()
      .join(','),
  );
  const quote = useQuery({
    ...quoteOptions,
    enabled: !!planCode && coverage.length > 0 && !!base?.available,
  });
  const error = reload.error ?? apply.error ?? submit.error ?? check.error ?? quote.error;
  // A refused purchase that names a hotel field (an empty place of the plan) sits under that field, not in the toast.
  const serverField = subscriptionSelectionServerField(error);
  const form = useForm({
    errors: translateFieldErrors(subscriptionSelectionFieldErrors(payload), message),
    order: subscriptionSelectionFieldOrder,
    values: { accommodationIds: coverage },
    server: serverFieldError(error, serverField, message),
    busy,
  });
  const sendRequest = (selection: SubscriptionSelection, quoted: SubscriptionQuote) => {
    submit.mutate(
      { ...selection, expectedQuote: quoted.token },
      {
        onSuccess: () => {
          setSent({ label: planLabel, months: selection.months, amount: quoted.amount });
          setConfirming(null);
        },
        onError: () => setConfirming(null),
      },
    );
  };
  const purchase = () => {
    if (props.requestOpen) return;
    setApplied(false);
    setPriceNotice(false);
    check.mutate(payload, {
      onSuccess: async (quoted) => {
        // Compare the summary captured at the press, not the token or a later background preview.
        const displayed = quote.data;
        const sameSummary =
          displayed &&
          displayed.amount === quoted.amount &&
          displayed.propertyLimit === quoted.propertyLimit &&
          displayed.roomLimit === quoted.roomLimit &&
          displayed.staffLimit === quoted.staffLimit &&
          displayed.lines.length === quoted.lines.length &&
          displayed.lines.every((line, index) => {
            const fresh = quoted.lines[index];
            return (
              fresh && line.name === fresh.name && line.quantity === fresh.quantity && line.amount === fresh.amount
            );
          });
        // Stop an older automatic preview from overwriting this authoritative quote.
        await queryClient.cancelQueries({ queryKey: quoteOptions.queryKey, exact: true });
        queryClient.setQueryData(quoteOptions.queryKey, quoted);
        if (!sameSummary) {
          setPriceNotice(true);
          return;
        }
        if (props.action === 'request') {
          if (quoted.replacedPlan) setConfirming({ selection: payload, quote: quoted });
          else sendRequest(payload, quoted);
        } else if (props.action === 'apply') {
          apply.mutate(
            { ...payload, expectedQuote: quoted.token },
            {
              onSuccess: (result) => {
                setRevision({ id: result.id, revision: result.revision });
                setApplied(true);
              },
            },
          );
        }
      },
    });
  };
  const replacedPlanLabel = (replaced: { code: string; name: string }) =>
    replaced.code === 'BASE' ? t('Gói tùy chọn') : replaced.name;
  return (
    <>
      <Form form={form} onSubmit={purchase}>
        <YStack gap={20} minWidth={0}>
          {!base?.available && (
            <Text role="status" muted>
              {t(
                props.action === 'apply'
                  ? 'Danh mục tùy chọn đang được chuẩn bị. Admin cần mở bán nền lưu trú và cấu hình giá trước khi áp dụng.'
                  : 'Danh mục gói đang được chuẩn bị.',
              )}
            </Text>
          )}
          <XStack gap={24} flexWrap="wrap" alignItems="flex-start" minWidth={0}>
            <YStack flex={1} flexBasis={520} minWidth={0} maxWidth="100%" gap={20}>
              <FieldGroup name="planCode" label={t('Chọn gói')} gap={12}>
                <XStack role="radiogroup" aria-label={t('Combo hoặc tự chọn')} gap={12} flexWrap="wrap" minWidth={0}>
                  {selectablePlans(props.catalog).map((plan) => (
                    <YStack key={plan.code} flex={1} flexBasis={145} minWidth={0}>
                      <RadioCard
                        selected={(hasRemoved ? 'BASE' : planCode) === plan.code}
                        label={plan.kind === 'BASE' ? t('Tùy chỉnh') : plan.name}
                        description={
                          plan.kind === 'BASE'
                            ? t('Chọn cụm theo nhu cầu')
                            : plan.prices.find((p) => p.months === months)
                              ? money(plan.prices.find((p) => p.months === months)!.amount) +
                                ' / ' +
                                t('{0} tháng', months)
                              : t('Chưa có giá cho kỳ này')
                        }
                        disabled={busy}
                        onSelect={() => {
                          reset();
                          setPlanCode(plan.code);
                          setQuantities(plan.kind === 'BASE' ? suggested : {});
                          setOptions([...plan.componentCodes, ...(plan.kind === 'BASE' ? Object.keys(suggested) : [])]);
                        }}
                      />
                    </YStack>
                  ))}
                </XStack>
              </FieldGroup>
              <Field label={t('Kỳ sử dụng')}>
                <SelectField
                  appearance="popover"
                  accessibilityLabel={t('Kỳ sử dụng')}
                  value={String(months)}
                  disabled={busy}
                  options={[1, 3, 6, 12].map((m) => ({ value: String(m), label: t('{0} tháng', m) }))}
                  onValueChange={(value) => {
                    reset();
                    setMonths(subscriptionMonthsSchema.parse(Number(value)));
                  }}
                />
              </Field>
              <FormPanel gap={12} padding={16} title={t('Nền tảng bắt buộc')}>
                <XStack gap={12} alignItems="center" flexWrap="wrap">
                  <Text fontWeight="600">{t('Nền lưu trú')}</Text>
                  <StatusPill compact tone="neutral">
                    {t('Luôn bao gồm')}
                  </StatusPill>
                </XStack>
                <Text muted fontSize={13}>
                  {base?.description || t('Lưu trú · Nhận / trả phòng · Tài khoản lưu trú')}
                </Text>
                {hasRemoved && (
                  <Text role="status">{t('Đã bỏ thành phần combo: cấu hình này sẽ tính theo giá chọn lẻ.')}</Text>
                )}
              </FormPanel>
              {(planCode === 'BASE' || hasRemoved) && (
                <FormPanel title={t('Hạn mức sử dụng')} padding={16} gap={8}>
                  {capacityItems.map(({ code, label, limit }) => {
                    const item = props.catalog.find((p) => p.code === code && p.kind === 'CAPACITY');
                    const quantity = quantities[code] ?? 0;
                    const block = item?.[limit] ?? 0;
                    const monthlyPrice = item?.prices.find((p) => p.months === 1);
                    const used = props.usage.filter((u) => coverage.includes(u.accommodationId));
                    const count = subscriptionUsageTotals(used)[limit];
                    const change = (value: number) => {
                      reset();
                      setQuantities((current) =>
                        Object.fromEntries(Object.entries({ ...current, [code]: value }).filter(([, n]) => n > 0)),
                      );
                      setOptions((current) => [...current.filter((c) => c !== code), ...(value > 0 ? [code] : [])]);
                    };
                    return (
                      <XStack
                        key={code}
                        gap={12}
                        flexWrap="wrap"
                        alignItems="center"
                        paddingVertical={8}
                        borderBottomWidth={1}
                        borderColor="$borderColor"
                      >
                        <YStack flex={1} flexBasis={140} gap={6}>
                          <Text fontWeight="600">{t(label)}</Text>
                          <Text muted fontSize={13}>
                            {t('Đã bao gồm {0} · Đang dùng {1}', base?.[limit] ?? 0, count)}
                          </Text>
                        </YStack>
                        <StepperField
                          label={t(label)}
                          hideLabel
                          min={0}
                          max={item?.available ? 100000 : quantity * block}
                          step={block || 1}
                          value={quantity * block}
                          disabled={busy || block <= 0}
                          onChange={(value) => change(value / block)}
                        />
                        <YStack flexBasis={180} gap={6}>
                          <Text fontSize={13}>
                            {!item?.available
                              ? t('Chưa mở bán')
                              : monthlyPrice
                                ? t(
                                    '+{0} mỗi {1}',
                                    money(monthlyPrice.amount),
                                    block === 1 && limit === 'propertyLimit'
                                      ? t('cơ sở')
                                      : t(
                                          {
                                            propertyLimit: '{0} cơ sở',
                                            roomLimit: '{0} phòng',
                                            staffLimit: '{0} nhân viên',
                                          }[limit],
                                          block,
                                        ),
                                  )
                                : t('Chưa có giá cho kỳ này')}
                          </Text>
                        </YStack>
                      </XStack>
                    );
                  })}
                </FormPanel>
              )}
              <FormPanel gap={8} title={t('Cụm tính năng')}>
                {props.catalog.filter((p) => p.kind === 'FEATURE').length === 0 && (
                  <Text muted>{t('Chưa có lựa chọn đang mở bán.')}</Text>
                )}
                {props.catalog
                  .filter((p) => p.kind === 'FEATURE')
                  .map((item) => {
                    const bundled = selectedPlan?.componentCodes.includes(item.code) && !hasRemoved;
                    const price = item.prices.find((p) => p.months === months);
                    const unavailable = busy || (!item.available && !options.includes(item.code));
                    return (
                      <XStack
                        key={item.code}
                        gap={12}
                        alignItems="flex-start"
                        paddingVertical={14}
                        minWidth={0}
                        borderBottomWidth={1}
                        borderColor="$borderColor"
                      >
                        <Checkbox
                          id={'option-' + item.code}
                          checked={options.includes(item.code)}
                          disabled={unavailable}
                          onCheckedChange={(value) => {
                            reset();
                            const next = togglePlanFeature(
                              props.catalog,
                              { planCode, optionCodes: options, optionQuantities: quantities },
                              item.code,
                              value === true,
                            );
                            setOptions(next.optionCodes);
                            setQuantities(next.optionQuantities);
                          }}
                        />
                        <YStack flex={1} minWidth={0} gap={6}>
                          <Label htmlFor={'option-' + item.code} cursor={unavailable ? 'not-allowed' : 'pointer'}>
                            {item.name}
                          </Label>
                          {!!item.description && (
                            <Text muted fontSize={13}>
                              {item.description}
                            </Text>
                          )}
                          <Text fontWeight="600" fontSize={13}>
                            {!item.available
                              ? t('Chưa mở bán')
                              : bundled
                                ? t('Đã gồm trong combo')
                                : price
                                  ? money(price.amount)
                                  : t('Chưa có giá cho kỳ này')}
                          </Text>
                        </YStack>
                      </XStack>
                    );
                  })}
              </FormPanel>
              <FormPanel gap={16} title={t('Cơ sở dùng chung')}>
                <FieldGroup name="accommodationIds" label={t('Cơ sở dùng chung')} gap={16}>
                  <YStack gap={16}>
                    {props.hotels
                      .filter((h) => h.ownerId === props.property.ownerId)
                      .map((hotel) => (
                        <XStack key={hotel.id} gap={12} alignItems="center">
                          <Checkbox
                            id={'selected-property-' + hotel.id}
                            checked={coverage.includes(hotel.id)}
                            disabled={busy}
                            onCheckedChange={(checked) => {
                              reset();
                              setCoverage((current) =>
                                checked === true ? [...current, hotel.id] : current.filter((id) => id !== hotel.id),
                              );
                            }}
                          />
                          <Label htmlFor={'selected-property-' + hotel.id} cursor={busy ? 'not-allowed' : 'pointer'}>
                            {hotel.name}
                          </Label>
                        </XStack>
                      ))}
                  </YStack>
                </FieldGroup>
                <InfoCallout tone="warning">
                  {t('Sau khi gói được duyệt, không thể đổi khách sạn đến hết kỳ.')}
                </InfoCallout>
                <Text muted fontSize={13}>
                  {t('Hạn mức phòng và nhân viên tính tổng trên các cơ sở thuộc gói.')}
                </Text>
              </FormPanel>
            </YStack>
            <YStack
              role="region"
              aria-label={t('Gói của bạn')}
              flexBasis={320}
              flexGrow={0}
              flexShrink={1}
              width="100%"
              maxWidth="100%"
              minWidth={0}
            >
              <FormPanel gap={16} title={t('Gói của bạn')}>
                <Text fontWeight="600">{planCode === null ? t('Chưa chọn') : planLabel}</Text>
                <Text muted>{t('{0} cơ sở · {1} tháng', coverage.length, months)}</Text>
                {quote.data ? (
                  <>
                    {quote.data.lines.map((line) => (
                      <XStack key={line.code} gap={16} justifyContent="space-between">
                        <Text flex={1}>{message(subscriptionLineMessage(line))}</Text>
                        <Text>{money(line.amount)}</Text>
                      </XStack>
                    ))}
                    <XStack
                      gap={16}
                      justifyContent="space-between"
                      borderTopWidth={1}
                      borderColor="$borderColor"
                      paddingTop={16}
                    >
                      <Text fontWeight="600">{t('Tổng giá')}</Text>
                      <Text fontSize={22} fontWeight="700" color="$primary">
                        {money(quote.data.amount)}
                      </Text>
                    </XStack>
                    <YStack gap={12} borderTopWidth={1} borderColor="$borderColor" paddingTop={16}>
                      <Text fontWeight="600">{t('Hạn mức sử dụng')}</Text>
                      <XStack gap={8} flexWrap="wrap">
                        {[
                          [quote.data.propertyLimit, 'Cơ sở'],
                          [quote.data.roomLimit, 'Phòng'],
                          [quote.data.staffLimit, 'Nhân viên'],
                        ].map(([value, label]) => (
                          <YStack
                            key={label}
                            flex={1}
                            flexBasis={70}
                            padding={12}
                            borderRadius={8}
                            backgroundColor="$subtle"
                            gap={6}
                            alignItems="center"
                          >
                            <Text fontSize={22} fontWeight="700">
                              {value}
                            </Text>
                            <Text fontSize={12} muted>
                              {t(String(label))}
                            </Text>
                          </YStack>
                        ))}
                      </XStack>
                    </YStack>
                    <Text muted fontSize={13}>
                      {t(
                        'Hiệu lực {0} – {1}',
                        formatDateTime(quote.data.startsAt, intl),
                        formatDateTime(quote.data.expiresAt, intl),
                      )}
                    </Text>
                    {quote.data.replacedPlan && (
                      <Text role="status" fontSize={13}>
                        {t(
                          'Gói {0} hiện tại sẽ kết thúc khi gói mới được kích hoạt; giá tính đủ, không bù trừ.',
                          replacedPlanLabel(quote.data.replacedPlan),
                        )}
                      </Text>
                    )}
                    {props.action === 'apply' && (
                      <Text muted fontSize={13}>
                        {t('Áp dụng ngay sau khi xác nhận. Quyền thao tác vẫn theo tài khoản.')}
                      </Text>
                    )}
                  </>
                ) : (
                  <Text role="status" muted>
                    {t(
                      !base?.available
                        ? 'Danh mục gói đang được chuẩn bị.'
                        : !planCode
                          ? 'Chọn một gói để xem tổng giá.'
                          : !coverage.length
                            ? 'Chọn ít nhất một cơ sở dùng chung gói.'
                            : quote.isFetching
                              ? 'Đang tính tổng giá…'
                              : 'Chưa thể tính tổng giá. Vui lòng thử lại.',
                    )}
                  </Text>
                )}
                {quote.isError && (
                  <Button intent="link" disabled={busy} onPress={() => void quote.refetch()}>
                    {t('Thử lại')}
                  </Button>
                )}
                {quote.data?.capacityViolations
                  // An empty place of the plan is reported under "Cơ sở dùng chung" when the purchase is pressed.
                  .filter((issue) => issue.resource !== 'coverage')
                  .map((issue) => (
                    <Text key={issue.resource} role="alert">
                      {message(requestError(subscriptionCapacityError(issue)))}
                    </Text>
                  ))}
                {quote.data && (quote.data.roomLimit > 100 || quote.data.propertyLimit > 2) && (
                  <Text role="status">
                    {t(
                      'Nhu cầu trên 100 phòng hoặc 2 cơ sở: liên hệ Agency để tư vấn Enterprise. Bạn vẫn có thể mua cấu hình này.',
                    )}
                  </Text>
                )}
                {props.existing && (
                  <Text muted fontSize={13}>
                    {t('Gói hiện tại hết hạn lúc {0}', formatDateTime(props.existing.expiresAt, intl))}
                  </Text>
                )}
                <YStack gap={10} borderTopWidth={1} borderColor="$borderColor" paddingTop={16}>
                  <Text fontWeight="600">{t('Phạm vi áp dụng')}</Text>
                  {props.hotels
                    .filter((hotel) => coverage.includes(hotel.id))
                    .map((hotel) => (
                      <Text key={hotel.id} muted fontSize={13}>
                        {hotel.name}
                      </Text>
                    ))}
                </YStack>
              </FormPanel>
            </YStack>
          </XStack>
          <YStack
            position="sticky"
            bottom={0}
            backgroundColor="$background"
            borderTopWidth={1}
            borderColor="$borderColor"
            padding={16}
            gap={12}
          >
            {priceNotice && (
              <Text role="status">{t('Giá vừa thay đổi. Vui lòng xem lại tổng giá rồi bấm Chốt gói.')}</Text>
            )}
            {applied && (
              <Text role="status" color="$primary">
                {t('Đã áp dụng gói sử dụng.')}
              </Text>
            )}
            {error && !serverField && (
              <ToastNotice tone="error" eventKey={error}>
                {message(requestError(error))}
              </ToastNotice>
            )}
            {props.action === 'request' && props.requestOpen ? (
              <XStack justifyContent="space-between" alignItems="center" gap={12} flexWrap="wrap">
                <XStack alignItems="center" gap={12}>
                  <Clock size={20} color="$desktopCautionText" />
                  <Text>{t('Đã có yêu cầu đang chờ xử lý')}</Text>
                </XStack>
                {props.onViewRequests && (
                  <Button intent="link" onPress={props.onViewRequests}>
                    {t('Xem yêu cầu →')}
                  </Button>
                )}
              </XStack>
            ) : (
              <XStack justifyContent="flex-end" alignItems="center" gap={12} flexWrap="wrap">
                <Text muted fontSize={13} flex={1} flexBasis={220}>
                  {t(
                    props.action === 'apply'
                      ? 'Thay đổi áp dụng ngay khi xác nhận.'
                      : props.action === 'request'
                        ? 'Chốt gói để gửi yêu cầu tới Agency quản lý cơ sở. Agency thu phí và chuyển StayFlow kích hoạt.'
                        : 'Chủ cơ sở chốt gói; Agency duyệt yêu cầu tại mục Yêu cầu gói.',
                  )}
                </Text>
                {error && (
                  <Button intent="link" disabled={busy} onPress={() => reload.mutate()}>
                    {t('Tải lại cấu hình')}
                  </Button>
                )}
                {props.action !== 'preview' && (
                  <Form.Submit disabled={props.action === 'apply' && applied}>
                    {t(busy ? 'Đang gửi…' : props.action === 'apply' ? 'Áp dụng ngay' : 'Chốt gói')}
                  </Form.Submit>
                )}
              </XStack>
            )}
          </YStack>
        </YStack>
      </Form>
      {confirming?.quote.replacedPlan && (
        <ConfirmationDialog
          title={t('Đổi sang gói {0}?', planLabel)}
          description={t(
            'Gói hiện tại ({0}) sẽ kết thúc ngay khi gói mới được kích hoạt. Giá gói mới tính đủ {1}, không trừ phần còn lại của gói cũ.',
            replacedPlanLabel(confirming.quote.replacedPlan),
            money(confirming.quote.amount),
          )}
          busy={submit.isPending}
          cancelLabel={t('Quay lại')}
          confirmLabel={t('Đồng ý, tiếp tục')}
          onConfirm={() => sendRequest(confirming.selection, confirming.quote)}
          onClose={() => setConfirming(null)}
        >
          {props.existing?.accommodationIds.some((id) => !coverage.includes(id)) && (
            <YStack gap={8}>
              <Text fontWeight="600">{t('Cơ sở sẽ bị khóa khi kích hoạt gói mới:')}</Text>
              {props.existing.accommodationIds
                .filter((id) => !coverage.includes(id))
                .map((id) => (
                  <Text key={id}>
                    {props.hotels.find((hotel) => hotel.id === id)?.name ?? t('Cơ sở không còn khả dụng')}
                  </Text>
                ))}
            </YStack>
          )}
        </ConfirmationDialog>
      )}
      {sent && (
        <DesktopOverlay
          mode="dialog"
          title={t('Đã gửi yêu cầu gói')}
          showClose
          onClose={() => setSent(null)}
          footer={
            <>
              <Button
                onPress={() => {
                  setSent(null);
                  props.onViewRequests?.();
                }}
              >
                {t('Xem yêu cầu')}
              </Button>
              <Button intent="outline" onPress={() => setSent(null)}>
                {t('Đóng')}
              </Button>
            </>
          }
        >
          <YStack gap={20} minWidth={0}>
            <YStack alignItems="center" backgroundColor="$pale" borderRadius={10} padding={12}>
              <YStack width="100%" maxWidth={320}>
                <SvgAsset asset={requestSentAsset} width="100%" />
              </YStack>
            </YStack>
            <Text muted>{t('Agency quản lý cơ sở đang xem yêu cầu. Gói chỉ thay đổi sau khi StayFlow kích hoạt.')}</Text>
            <Text fontWeight="700" backgroundColor="$subtle" borderRadius={8} padding={12}>
              {t('{0} · {1} tháng · {2}', sent.label, sent.months, money(sent.amount))}
            </Text>
            <StageSteps labelPlacement="below" current={2} labels={subscriptionRequestStepLabels.map(message)} />
          </YStack>
        </DesktopOverlay>
      )}
    </>
  );
}

/** The hotels a purchase covers: everything the Owner's subscription covers, plus the hotel being looked at. */
function coverageOf(existing: OwnerSubscription | undefined, propertyId: string) {
  return Array.from(new Set([...(existing?.accommodationIds ?? []), propertyId]));
}
