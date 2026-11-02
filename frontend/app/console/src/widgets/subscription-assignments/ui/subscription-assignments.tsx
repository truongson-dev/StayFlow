import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Checkbox,
  Field,
  FieldGroup,
  Form,
  FormGrid,
  Label,
  LoadFailedState,
  Text,
  ToastNotice,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import { DesktopOverlay, DesktopOverlayClose, SelectField, StepperField, useDraftChanges } from '@di/ui/desktop.web';
import { accommodationCollectionQueryOptions, type Accommodation } from '@repo/entities/property';
import {
  ownerSubscriptionsQueryOptions,
  planFeatureCodes,
  subscriptionOptionLines,
  subscriptionLineMessage,
  type OwnerSubscription,
  type SubscriptionPlan,
} from '@repo/entities/subscription';
import {
  assignSubscriptionMutationOptions,
  subscriptionAssignmentFieldErrors,
  subscriptionAssignmentFieldOrder,
  subscriptionAssignmentSchema,
  type SubscriptionAssignment,
} from '@repo/features/manage-subscription';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { translateFieldErrors } from '@repo/shared/lib';
import { formatDateTime, requestError } from '@/shared/lib';

type Props = { client: HttpClient; sessionScope: string; getScope: () => string | null; plans: SubscriptionPlan[] };

/** The Admin's customer coverage workflow; controls and layout come from DiUI. */
export function SubscriptionAssignments(props: Props) {
  const { t, intl, message } = useConsoleText();
  const rows = useQuery(ownerSubscriptionsQueryOptions(props.client, props.sessionScope));
  const hotels = useQuery(accommodationCollectionQueryOptions(props.client, props.sessionScope));
  const [editing, setEditing] = useState<{ initial: OwnerSubscription | null } | null>(null);
  if (rows.isPending || hotels.isPending) return <Text muted>{t('Đang tải…')}</Text>;
  if (rows.isError || hotels.isError)
    return (
      <LoadFailedState
        message={t('Chưa tải được danh sách gói đang dùng.')}
        onRetry={() => {
          void rows.refetch();
          void hotels.refetch();
        }}
      />
    );
  return (
    <YStack gap={20} minWidth={0}>
      <XStack gap={16} justifyContent="space-between" alignItems="center" flexWrap="wrap">
        <Text muted>{t('Lịch sử gói khách đang dùng. Cấu hình tùy chọn được thay đổi tại Chọn gói sử dụng.')}</Text>
        <Button intent="link" onPress={() => setEditing({ initial: null })}>
          {t('Gán gói')}
        </Button>
      </XStack>
      <DataTable
        fit
        appearance="flat"
        label={t('Khách đang dùng')}
        rows={rows.data}
        rowKey={(row) => row.id}
        columns={[
          {
            key: 'owner',
            title: t('Chủ cơ sở'),
            width: 180,
            minWidth: 130,
            render: (row) =>
              hotels.data.find((h) => h.ownerId === row.ownerId)?.owner?.name ??
              hotels.data.find((h) => h.ownerId === row.ownerId)?.name ??
              '—',
          },
          {
            key: 'properties',
            title: t('Cơ sở dùng chung'),
            width: 260,
            minWidth: 180,
            render: (row) =>
              row.accommodationIds
                .map((id) => hotels.data.find((h) => h.id === id)?.name ?? t('Cơ sở không còn khả dụng'))
                .join(' · '),
          },
          {
            key: 'plan',
            title: t('Gói'),
            width: 130,
            minWidth: 90,
            render: (row) => (
              <YStack gap={4}>
                <Text>{props.plans.find((p) => p.code === row.planCode)?.name ?? row.planCode}</Text>
                {subscriptionOptionLines(row, props.plans).map((line) => (
                  <Text key={line.code} muted fontSize={13}>
                    {message(subscriptionLineMessage(line))}
                  </Text>
                ))}
              </YStack>
            ),
          },
          {
            key: 'expires',
            title: t('Hết hạn lúc'),
            width: 170,
            minWidth: 120,
            render: (row) => formatDateTime(row.expiresAt, intl),
          },
          {
            key: 'updated',
            title: t('Cập nhật'),
            width: 170,
            minWidth: 120,
            render: (row) => formatDateTime(row.updatedAt, intl),
          },
          {
            key: 'action',
            title: '',
            width: 100,
            minWidth: 80,
            render: (row) => (
              <Button intent="link" onPress={() => setEditing({ initial: row })}>
                {t('Đổi / gia hạn')}
              </Button>
            ),
          },
        ]}
      />
      {editing && (
        <AssignmentEditor
          {...props}
          hotels={hotels.data}
          subscriptions={rows.data}
          initial={editing.initial}
          onClose={() => setEditing(null)}
        />
      )}
    </YStack>
  );
}

function AssignmentEditor({
  client,
  sessionScope,
  getScope,
  plans,
  hotels,
  subscriptions,
  initial,
  onClose,
}: Props & {
  hotels: Accommodation[];
  subscriptions: OwnerSubscription[];
  initial: OwnerSubscription | null;
  onClose: () => void;
}) {
  const { t, intl, message } = useConsoleText();
  const [draft, setDraft] = useState<SubscriptionAssignment>(() => ({
    subscriptionId: initial?.id ?? null,
    expectedRevision: initial?.revision ?? null,
    planCode: initial?.planCode ?? '',
    accommodationIds: initial?.accommodationIds ?? [],
    contractPropertyLimit: initial?.contractPropertyLimit ?? null,
    contractRoomLimit: initial?.contractRoomLimit ?? null,
    contractStaffLimit: initial?.contractStaffLimit ?? null,
    months: ([1, 3, 6, 12] as const).find((m) => m === initial?.months) ?? 1,
  }));
  const [owner, setOwner] = useState(initial?.ownerId ?? '');
  // An Owner has one subscription: assigning to an Owner that already has one changes that subscription in place.
  const current = subscriptions.find((s) => s.ownerId === owner);
  const assignment: SubscriptionAssignment = {
    ...draft,
    subscriptionId: current?.id ?? null,
    expectedRevision: current?.revision ?? null,
  };
  const action = useMutation(
    assignSubscriptionMutationOptions({ client, sessionScope, getScope, queryClient: useQueryClient() }),
  );
  const dirty = useDraftChanges({ draft, owner });
  const plan = plans.find((p) => p.code === draft.planCode);
  const contract = plan?.propertyLimit === null;
  const owners = Array.from(new Set(hotels.map((h) => h.ownerId))).map((id) => ({
    value: id,
    label:
      hotels.find((h) => h.ownerId === id)?.owner?.name ??
      hotels
        .filter((h) => h.ownerId === id)
        .map((h) => h.name)
        .join(' · '),
  }));
  const change = <K extends keyof SubscriptionAssignment>(key: K, value: SubscriptionAssignment[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const offered = plans.filter((p) => p.kind === 'COMBO' && p.available && planFeatureCodes(p, plans).length > 0);
  const form = useForm({
    errors: translateFieldErrors(subscriptionAssignmentFieldErrors(assignment, { owner, planKnown: !!plan }), message),
    order: subscriptionAssignmentFieldOrder,
    busy: action.isPending,
  });
  const save = () => {
    const result = subscriptionAssignmentSchema.safeParse(assignment);
    if (result.success) action.mutate(result.data, { onSuccess: onClose });
  };
  return (
    <Form form={form} onSubmit={save}>
      <DesktopOverlay
        mode="drawer"
        title={t(initial ? 'Đổi hoặc gia hạn gói khách hàng' : 'Gán gói cho khách hàng')}
        showClose
        closeDisabled={action.isPending}
        isDirty={dirty}
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={action.isPending} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit busyLabel={t('Đang lưu…')}>{t('Lưu gói')}</Form.Submit>
          </>
        }
      >
        <Field label={t('Chủ cơ sở')} name="owner">
          {({ id, describedBy, invalid }) => (
            <SelectField
              id={id}
              describedBy={describedBy}
              invalid={invalid}
              accessibilityLabel={t('Chủ cơ sở')}
              value={owner}
              disabled={!!initial || action.isPending}
              options={[{ value: '', label: t('Chọn chủ cơ sở') }, ...owners]}
              onValueChange={(value) => {
                setOwner(value);
                change('accommodationIds', subscriptions.find((s) => s.ownerId === value)?.accommodationIds ?? []);
              }}
            />
          )}
        </Field>
        <Field label={t('Gói')} name="planCode">
          {({ id, describedBy, invalid }) => (
            <SelectField
              id={id}
              describedBy={describedBy}
              invalid={invalid}
              accessibilityLabel={t('Gói')}
              value={draft.planCode}
              disabled={action.isPending}
              options={[{ value: '', label: t('Chọn gói') }, ...offered.map((p) => ({ value: p.code, label: p.name }))]}
              onValueChange={(value) => {
                const next = plans.find((p) => p.code === value);
                setDraft((d) => ({
                  ...d,
                  planCode: value,
                  contractPropertyLimit: next?.propertyLimit === null ? 1 : null,
                  contractRoomLimit: next?.propertyLimit === null ? 20 : null,
                  contractStaffLimit: next?.propertyLimit === null ? 5 : null,
                }));
              }}
            />
          )}
        </Field>
        <Text muted fontSize={13}>
          {t('Chỉ các gói đang cung cấp và đã cấu hình tính năng mới có thể được gán.')}
        </Text>
        <Field label={t('Kỳ sử dụng')}>
          <SelectField
            accessibilityLabel={t('Kỳ sử dụng')}
            value={String(draft.months)}
            disabled={action.isPending}
            options={[1, 3, 6, 12].map((m) => ({ value: String(m), label: t('{0} tháng', m) }))}
            onValueChange={(value) => change('months', Number(value) as SubscriptionAssignment['months'])}
          />
        </Field>
        {current && (
          <Text muted fontSize={13}>
            {t('Hết hạn hiện tại: {0}', formatDateTime(current.expiresAt, intl))}
          </Text>
        )}
        {owner && (
          <FieldGroup name="accommodationIds" label={t('Cơ sở dùng chung')} gap={12}>
            <YStack gap={12}>
              <Text fontWeight="600">{t('Cơ sở dùng chung')}</Text>
              {hotels
                .filter((h) => h.ownerId === owner)
                .map((h) => (
                  <XStack key={h.id} gap={10} alignItems="center">
                    <Checkbox
                      id={'coverage-' + h.id}
                      disabled={action.isPending}
                      checked={draft.accommodationIds.includes(h.id)}
                      onCheckedChange={(checked) =>
                        change(
                          'accommodationIds',
                          checked === true
                            ? [...draft.accommodationIds, h.id]
                            : draft.accommodationIds.filter((id) => id !== h.id),
                        )
                      }
                    />
                    <YStack flex={1}>
                      <Label htmlFor={'coverage-' + h.id} cursor={action.isPending ? 'not-allowed' : 'pointer'}>
                        {h.name}
                      </Label>
                    </YStack>
                  </XStack>
                ))}
            </YStack>
          </FieldGroup>
        )}
        {contract ? (
          <FieldGroup name="contractLimits" label={t('Hạn mức hợp đồng')}>
            <FormGrid columns={3} minColumnWidth={120} responsive gap={16}>
              {(
                [
                  ['contractPropertyLimit', 'Cơ sở'],
                  ['contractRoomLimit', 'Phòng'],
                  ['contractStaffLimit', 'Nhân viên'],
                ] as const
              ).map(([key, label]) => (
                <StepperField
                  key={key}
                  label={t(label)}
                  value={draft[key] ?? 1}
                  min={1}
                  max={100000}
                  disabled={action.isPending}
                  required
                  onChange={(value) => change(key, value)}
                />
              ))}
            </FormGrid>
          </FieldGroup>
        ) : (
          plan && (
            <Text muted>
              {t(
                'Hạn mức: {0} cơ sở · {1} phòng · {2} nhân viên.',
                plan.propertyLimit ?? 0,
                plan.roomLimit ?? 0,
                plan.staffLimit ?? 0,
              )}
            </Text>
          )
        )}
        <Text muted fontSize={13}>
          {t(
            'Hạn mức tính tổng trên các cơ sở cùng chủ. Gói có hiệu lực ngay sau khi lưu. Gia hạn đúng gói đang dùng thì kỳ mới nối tiếp kỳ hiện tại; đổi sang gói khác thì kỳ mới tính từ lúc lưu, đủ giá, không bù trừ gói cũ.',
          )}
        </Text>
        {action.isError && (
          <ToastNotice tone="error" eventKey={action.error}>
            {message(requestError(action.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
