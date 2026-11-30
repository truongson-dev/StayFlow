import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Checkbox,
  Disclosure,
  Field,
  FieldGroup,
  Form,
  MoneyInput,
  FormField,
  FormGrid,
  FormPanel,
  Label,
  SwitchField,
  Text,
  ToastNotice,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import {
  pricedComboCodeSchema,
  subscriptionEntitlementGroupLabels,
  type EntitlementDefinition,
  type SubscriptionPlan,
} from '@repo/entities/subscription';
import {
  planDraftFieldErrors,
  planDraftFieldOrder,
  planDraftSchema,
  savePlanMutationOptions,
  type PlanDraft,
} from '@repo/features/manage-subscription';
import type { HttpClient } from '@repo/shared/api';
import { parseMoney, translateFieldErrors } from '@repo/shared/lib';
import { StepperField, SelectField, useDraftChanges } from '@di/ui/desktop.web';
import { ConfirmationDialog } from '@/shared/ui';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';

export function SubscriptionPlanEditor({
  client,
  sessionScope,
  getScope,
  initial,
  definitions,
  catalog,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  initial: SubscriptionPlan | null;
  definitions: EntitlementDefinition[];
  catalog: SubscriptionPlan[];
  onClose: (saved?: SubscriptionPlan) => void;
}) {
  const { t, message, intl } = useConsoleText();
  const [draft, setDraft] = useState<PlanDraft>(() =>
    initial
      ? {
          ...initial,
          expectedVersionId: initial.versionId,
          prices: initial.prices.map((p) => ({ months: p.months as 1 | 3 | 6 | 12, amount: p.amount })),
        }
      : {
          code: '',
          name: '',
          description: '',
          expectedVersionId: null,
          propertyLimit: 0,
          roomLimit: 0,
          staffLimit: 0,
          prices: [],
          kind: 'FEATURE',
          componentCodes: [],
          permissionCodes: [],
          available: false,
        },
  );
  const fixedTerms = useRef({
    propertyLimit: draft.propertyLimit ?? 1,
    roomLimit: draft.roomLimit ?? 20,
    staffLimit: draft.staffLimit ?? 5,
    prices: draft.prices,
  });
  const [confirm, setConfirm] = useState(false);
  const action = useMutation(
    savePlanMutationOptions({ client, sessionScope, getScope, queryClient: useQueryClient() }),
  );
  const dirty = useDraftChanges(draft);
  const [discard, setDiscard] = useState(false);
  const close = () => {
    if (dirty) setDiscard(true);
    else onClose();
  };
  const contract = draft.propertyLimit === null;
  const managedPrices =
    initial?.kind === 'COMBO' &&
    initial.propertyLimit !== null &&
    pricedComboCodeSchema.safeParse(initial.code).success;
  const change = <K extends keyof PlanDraft>(key: K, value: PlanDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setConfirm(false);
  };
  const byGroup = definitions.reduce<Record<string, EntitlementDefinition[]>>((result, item) => {
    (result[item.group] ??= []).push(item);
    return result;
  }, {});
  const money = (amount: number) =>
    new Intl.NumberFormat(intl, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount);
  const form = useForm({
    errors: translateFieldErrors(planDraftFieldErrors(draft), message),
    order: planDraftFieldOrder,
    busy: action.isPending,
  });
  const save = () => {
    if (initial && !confirm) {
      setConfirm(true);
      return;
    }
    const checked = planDraftSchema.safeParse(draft);
    if (checked.success) action.mutate(checked.data, { onSuccess: onClose });
  };
  const components = catalog.filter((p) => p.kind === 'FEATURE');
  return (
    <Form form={form} onSubmit={save}>
      <YStack gap={20} minWidth={0}>
        <XStack alignItems="center" gap={12}>
          <Button intent="link" onPress={close} disabled={action.isPending}>
            {t('← Danh mục gói')}
          </Button>
          <Text variant="subtitle">{t(initial ? 'Chỉnh sửa gói' : 'Tạo gói')}</Text>
        </XStack>
        <XStack gap={24} alignItems="flex-start" flexWrap="wrap" minWidth={0}>
          <YStack gap={16} flex={1} flexBasis={360} minWidth={0}>
            <FormPanel title={t('Thông tin gói')} gap={16}>
              <Field label={t('Loại mục')} name="kind">
                {({ id, describedBy, invalid }) => (
                  <SelectField
                    id={id}
                    describedBy={describedBy}
                    invalid={invalid}
                    accessibilityLabel={t('Loại mục')}
                    value={draft.kind}
                    disabled={!!initial || action.isPending}
                    options={[
                      { value: 'FEATURE', label: t('Cụm tính năng') },
                      { value: 'CAPACITY', label: t('Mở rộng hạn mức') },
                      { value: 'COMBO', label: t('Combo') },
                      ...(initial?.kind === 'BASE' ? [{ value: 'BASE', label: t('Nền bắt buộc') }] : []),
                    ]}
                    onValueChange={(value) =>
                      setDraft((d) => ({
                        ...d,
                        kind: value as PlanDraft['kind'],
                        componentCodes: [],
                        permissionCodes: [],
                        propertyLimit: value === 'COMBO' ? 1 : 0,
                        roomLimit: value === 'COMBO' ? 20 : value === 'CAPACITY' ? 10 : 0,
                        staffLimit: value === 'COMBO' ? 5 : 0,
                      }))
                    }
                  />
                )}
              </Field>
              <FormGrid columns={2} minColumnWidth={180} responsive gap={20}>
                <FormField
                  label={t('Tên gói')}
                  name="name"
                  value={draft.name}
                  onChange={(v) => change('name', v)}
                  required
                  disabled={action.isPending}
                />
                <FormField
                  label={t('Mã gói')}
                  name="code"
                  value={draft.code}
                  onChange={(v) => change('code', v.toUpperCase())}
                  required
                  disabled={!!initial || action.isPending}
                  hint={t('Mã gói không thể thay đổi sau khi tạo.')}
                />
              </FormGrid>
              <FormField
                label={t('Mô tả (tùy chọn)')}
                name="description"
                value={draft.description}
                onChange={(v) => change('description', v)}
                multiline
                disabled={action.isPending}
              />
              <SwitchField
                inline
                label={t('Đang cung cấp')}
                hint={t('Tắt để ngừng cấp mới; khách đã được gán vẫn giữ gói.')}
                checked={draft.available}
                onCheckedChange={(v) => change('available', v)}
                disabled={action.isPending}
              />
            </FormPanel>
            <FormPanel title={t(draft.kind === 'FEATURE' ? 'Giá theo kỳ' : 'Giá & hạn mức')} gap={20}>
              {draft.kind === 'COMBO' && (
                <SwitchField
                  inline
                  label={t('Theo hợp đồng')}
                  checked={contract}
                  disabled={action.isPending || draft.kind !== 'COMBO'}
                  onCheckedChange={(v) => {
                    if (v) {
                      fixedTerms.current = {
                        propertyLimit: draft.propertyLimit ?? 1,
                        roomLimit: draft.roomLimit ?? 20,
                        staffLimit: draft.staffLimit ?? 5,
                        prices: draft.prices,
                      };
                    }
                    setDraft((d) => ({
                      ...d,
                      ...(v
                        ? { propertyLimit: null, roomLimit: null, staffLimit: null, prices: [] }
                        : fixedTerms.current),
                    }));
                    setConfirm(false);
                  }}
                />
              )}
              {contract ? (
                <Text muted>{t('Nhập hạn mức cụ thể khi gán gói cho khách hàng.')}</Text>
              ) : (
                <>
                  <FieldGroup name="prices" label={t('Giá theo kỳ')} gap={20}>
                    {managedPrices && <Text muted>{t('Chỉnh giá combo tại mục Bảng giá StayFlow.')}</Text>}
                    <FormGrid columns={4} minColumnWidth={120} responsive gap={16}>
                      {([1, 3, 6, 12] as const).map((months) => (
                        <Field key={months} label={t('{0} tháng (VND)', months)}>
                          {({ id }) => (
                            <MoneyInput
                              id={id}
                              appearance="desktop"
                              locale={intl}
                              value={
                                draft.prices.some((p) => p.months === months)
                                  ? new Intl.NumberFormat(intl).format(
                                      draft.prices.find((p) => p.months === months)!.amount,
                                    )
                                  : ''
                              }
                              readOnly={managedPrices}
                              disabled={action.isPending}
                              placeholder={t('Không cung cấp')}
                              onChangeText={(value) =>
                                change('prices', [
                                  ...draft.prices.filter((p) => p.months !== months),
                                  ...(value.trim() ? [{ months, amount: parseMoney(value) ?? 0 }] : []),
                                ])
                              }
                            />
                          )}
                        </Field>
                      ))}
                    </FormGrid>
                  </FieldGroup>
                  {draft.kind !== 'FEATURE' && (
                    <FieldGroup name="limits" label={t('Hạn mức dùng chung')} gap={20}>
                      <FormGrid columns={3} minColumnWidth={140} responsive gap={16}>
                        {(
                          [
                            ['propertyLimit', 'Cơ sở'],
                            ['roomLimit', 'Phòng'],
                            ['staffLimit', 'Nhân viên'],
                          ] as const
                        ).map(([key, label]) => (
                          <StepperField
                            key={key}
                            label={t(label)}
                            value={draft[key] ?? 1}
                            min={draft.kind === 'CAPACITY' ? 0 : 1}
                            max={100000}
                            onChange={(v) => change(key, v)}
                            disabled={action.isPending}
                            required
                          />
                        ))}
                      </FormGrid>
                    </FieldGroup>
                  )}
                  {draft.kind !== 'FEATURE' && (
                    <Text muted fontSize={12}>
                      {t('Hạn mức tính tổng trên các cơ sở cùng chủ.')}
                    </Text>
                  )}
                </>
              )}
            </FormPanel>
            {draft.kind === 'COMBO' && (
              <FormPanel title={t('Các cụm trong combo')}>
                <Text muted>
                  {t(
                    'Nền lưu trú luôn được bao gồm. Giá combo là giá trọn gói; hạn mức ở trên là tổng hạn mức của combo.',
                  )}
                </Text>
                {components.length > 0 && (
                  <FieldGroup name="componentCodes" label={t('Các cụm trong combo')} gap={28}>
                    <YStack gap={28}>
                      {components.map((p) => (
                        <XStack key={p.code} gap={12} alignItems="center">
                          <Checkbox
                            id={'component-' + p.code}
                            checked={draft.componentCodes.includes(p.code)}
                            disabled={action.isPending}
                            onCheckedChange={(checked) =>
                              change(
                                'componentCodes',
                                checked === true
                                  ? [...draft.componentCodes, p.code]
                                  : draft.componentCodes.filter((c) => c !== p.code),
                              )
                            }
                          />
                          <Label htmlFor={'component-' + p.code} cursor={action.isPending ? 'not-allowed' : 'pointer'}>
                            {p.name}
                          </Label>
                        </XStack>
                      ))}
                    </YStack>
                  </FieldGroup>
                )}
              </FormPanel>
            )}
            {draft.kind !== 'CAPACITY' && (
              <FormPanel title={t(draft.kind === 'COMBO' ? 'Quyền riêng của combo' : 'Tính năng của gói')} gap={12}>
                <Text muted fontSize={13}>
                  {t('Gói giới hạn tính năng. Quyền thao tác vẫn do phân quyền tài khoản quyết định.')}
                </Text>
                {definitions.length > 0 && (
                  <FieldGroup
                    name="permissionCodes"
                    label={t(draft.kind === 'COMBO' ? 'Quyền riêng của combo' : 'Tính năng của gói')}
                    gap={12}
                  >
                    <YStack gap={12}>
                      {Object.entries(byGroup).map(([group, items]) => {
                        const all = items ?? [];
                        const selected = all.filter((x) => draft.permissionCodes.includes(x.code)).length;
                        return (
                          <YStack
                            key={group}
                            gap={12}
                            paddingVertical={12}
                            borderTopWidth={1}
                            borderColor="$borderColor"
                          >
                            <SwitchField
                              inline
                              label={t(subscriptionEntitlementGroupLabels[group] ?? group)}
                              hint={t('{0}/{1} quyền được cấp', selected, all.length)}
                              checked={selected > 0}
                              disabled={action.isPending}
                              onCheckedChange={(value) =>
                                change('permissionCodes', [
                                  ...draft.permissionCodes.filter((code) => !all.some((x) => x.code === code)),
                                  ...(value ? all.map((x) => x.code) : []),
                                ])
                              }
                            />
                            <Disclosure title={t('Chọn quyền chi tiết')} appearance="unboxed">
                              {all.map((item) => (
                                <XStack key={item.code} gap={10} alignItems="center">
                                  <Checkbox
                                    id={'entitlement-' + item.code}
                                    checked={draft.permissionCodes.includes(item.code)}
                                    disabled={action.isPending}
                                    onCheckedChange={(v) =>
                                      change(
                                        'permissionCodes',
                                        v === true
                                          ? [...draft.permissionCodes.filter((c) => c !== item.code), item.code]
                                          : draft.permissionCodes.filter((c) => c !== item.code),
                                      )
                                    }
                                  />
                                  <Label
                                    htmlFor={'entitlement-' + item.code}
                                    cursor={action.isPending ? 'not-allowed' : 'pointer'}
                                  >
                                    {item.name}
                                  </Label>
                                </XStack>
                              ))}
                            </Disclosure>
                          </YStack>
                        );
                      })}
                    </YStack>
                  </FieldGroup>
                )}
              </FormPanel>
            )}
          </YStack>
          <YStack width={300} flexGrow={0} maxWidth="100%" gap={16}>
            <FormPanel title={t('Tóm tắt')} gap={20}>
              <Text fontSize={24} fontWeight="700">
                {draft.name || t('Gói mới')}
              </Text>
              <Text fontSize={18} fontWeight="600">
                {contract
                  ? t('Theo hợp đồng')
                  : draft.prices.some((p) => p.months === 1)
                    ? t('{0} / tháng', money(draft.prices.find((p) => p.months === 1)!.amount))
                    : t('Chọn kỳ hạn để xem giá')}
              </Text>
              {draft.kind !== 'FEATURE' && (
                <YStack gap={12} paddingTop={16} borderTopWidth={1} borderColor="$borderColor">
                  <Text fontWeight="600">{t('Hạn mức dùng chung')}</Text>
                  <Text>
                    {contract
                      ? t('Theo hợp đồng')
                      : t(
                          '{0} cơ sở · {1} phòng · {2} nhân viên',
                          draft.propertyLimit ?? 0,
                          draft.roomLimit ?? 0,
                          draft.staffLimit ?? 0,
                        )}
                  </Text>
                </YStack>
              )}
              <Text>{t('{0} quyền được cấp', draft.permissionCodes.length)}</Text>
              <Text muted fontSize={13}>
                {t('Quyền của gói không thay thế quyền tài khoản.')}
              </Text>
            </FormPanel>
            {initial && (
              <FormPanel padding={20} gap={12}>
                <Text fontWeight="600">{t('Áp dụng ngay')}</Text>
                <Text muted fontSize={13}>
                  {t('Giá và quyền mới áp dụng ngay cho khách đang dùng gói.')}
                </Text>
              </FormPanel>
            )}
          </YStack>
        </XStack>
        <YStack
          position="sticky"
          bottom={0}
          zIndex={2}
          backgroundColor="$background"
          borderTopWidth={1}
          borderColor="$borderColor"
          padding={16}
          gap={12}
        >
          {confirm && (
            <Text role="alert">
              {t('Thay đổi sẽ có hiệu lực ngay cho mọi khách đang dùng gói. Bấm xác nhận để lưu.')}
            </Text>
          )}
          <XStack justifyContent="space-between" alignItems="center" gap={16}>
            <Text muted fontSize={12}>
              {t(
                initial
                  ? 'Thay đổi được lưu vào lịch sử gói.'
                  : 'Admin quản lý danh mục. Chủ cơ sở và Agency chọn để dùng.',
              )}
            </Text>
            <XStack gap={12}>
              <Button intent="outline" disabled={action.isPending} onPress={close}>
                {t('Hủy')}
              </Button>
              <Form.Submit>{t(confirm ? 'Xác nhận áp dụng' : initial ? 'Lưu thay đổi' : 'Tạo gói')}</Form.Submit>
            </XStack>
          </XStack>
        </YStack>
        {discard && (
          <ConfirmationDialog
            title={t('Bỏ thông tin chưa lưu và đóng?')}
            description={t('Thông tin đã nhập trong biểu mẫu sẽ không được lưu.')}
            busy={action.isPending}
            confirmLabel={t('Bỏ bản nháp')}
            onConfirm={onClose}
            onClose={() => setDiscard(false)}
          />
        )}
        {action.isError && (
          <ToastNotice tone="error" eventKey={action.error}>
            {message(requestError(action.error))}
          </ToastNotice>
        )}
      </YStack>
    </Form>
  );
}
