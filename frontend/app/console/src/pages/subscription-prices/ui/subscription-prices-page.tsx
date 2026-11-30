import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Field, FormGrid, FormPanel, Input, LoadFailedState, MoneyInput, Text, XStack, YStack } from '@di/ui';
import {
  adminSubscriptionPricesQueryOptions,
  comboDiscountTerms,
  pricedComboCodes,
  type AdminSubscriptionPrices,
  type PricedComboCode,
} from '@repo/entities/subscription';
import {
  comboPriceChange,
  comboPriceDraft,
  previewComboPricesQueryOptions,
  saveComboPricesMutationOptions,
  type ComboPriceDraft,
} from '@repo/features/manage-subscription';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';

type Session = { client: HttpClient; sessionScope: string; getScope: () => string | null };

const planNames: Record<PricedComboCode, string> = { STARTER: 'Starter', PRO: 'Professional', BUSINESS: 'Business' };

export function SubscriptionPricesPage(props: Session) {
  const { t } = useConsoleText();
  const query = useQuery(adminSubscriptionPricesQueryOptions(props.client, props.sessionScope));
  if (query.isPending) return <Text role="status">{t('Đang tải…')}</Text>;
  if (!query.data)
    return <LoadFailedState message={t('Chưa tải được bảng giá.')} onRetry={() => void query.refetch()} />;
  return (
    <PriceForm
      key={props.sessionScope}
      {...props}
      initial={query.data}
      reload={async () => (await query.refetch({ throwOnError: true })).data ?? []}
    />
  );
}

function PriceForm({
  initial,
  reload,
  ...session
}: Session & { initial: AdminSubscriptionPrices[]; reload: () => Promise<AdminSubscriptionPrices[]> }) {
  const { t, intl, message } = useConsoleText();
  const [plans, setPlans] = useState(initial);
  const [drafts, setDrafts] = useState<Partial<Record<PricedComboCode, ComboPriceDraft>>>({});
  const [saved, setSaved] = useState(false);
  const reloadPrices = useMutation({
    mutationFn: reload,
    onSuccess: (latest) => {
      setPlans(latest);
      setDrafts({});
      setSaved(false);
      save.reset();
    },
  });
  const save = useMutation(saveComboPricesMutationOptions(session, useQueryClient()));
  const rows = pricedComboCodes.flatMap((code) => {
    const plan = plans.find((item) => item.code === code);
    if (!plan) return [];
    const draft = drafts[code] ?? comboPriceDraft(plan, intl);
    return [{ plan, draft, ...comboPriceChange(plan, draft) }];
  });
  const invalid = rows.some((row) => row.invalid.length > 0);
  const changes = invalid ? [] : rows.flatMap((row) => (row.change ? [row.change] : []));
  const preview = useQuery(previewComboPricesQueryOptions(session, changes));
  const busy = save.isPending || reloadPrices.isPending;
  const error = reloadPrices.error ?? save.error ?? preview.error;
  const money = new Intl.NumberFormat(intl, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
  const changeDraft = (code: PricedComboCode, next: ComboPriceDraft) => {
    setDrafts((current) => ({ ...current, [code]: next }));
    setSaved(false);
    save.reset();
  };

  if (!rows.length) return <Text muted>{t('Chưa có combo niêm yết để chỉnh giá.')}</Text>;

  return (
    <YStack gap={20} minWidth={0}>
      <Text muted>{t('Nhập giá một tháng và mức giảm từng kỳ. Giá xem trước được công bố khi bạn lưu.')}</Text>
      {rows.map(({ plan, draft, invalid: fields, change }) => {
        const dirty = change != null || fields.length > 0;
        const shown = dirty ? preview.data?.find((item) => item.code === plan.code) : plan;
        return (
          <FormPanel key={plan.code} title={planNames[plan.code]} gap={16}>
            <FormGrid columns={4} minColumnWidth={155} responsive gap={16}>
              <Field
                label={t('Giá 1 tháng (VND)')}
                error={fields.includes(1) ? t('Nhập giá VND hợp lệ từ 0 đến 100 tỷ.') : undefined}
              >
                {({ id, describedBy, invalid: fieldInvalid }) => (
                  <MoneyInput
                    id={id}
                    appearance="desktop"
                    locale={intl}
                    value={draft.monthly}
                    aria-describedby={describedBy}
                    aria-invalid={fieldInvalid}
                    disabled={busy}
                    onChangeText={(monthly) => changeDraft(plan.code, { ...draft, monthly })}
                  />
                )}
              </Field>
              {comboDiscountTerms.map((months) => {
                const amount = shown?.prices.find((price) => price.months === months)?.amount;
                const estimated = plan.prices.some((price) => price.months === months && price.estimated);
                return (
                  <YStack key={months} gap={8} minWidth={0}>
                    <Field
                      label={t('Giảm kỳ {0} tháng (%)', months)}
                      hint={estimated ? t('% ước tính từ giá đã lưu.') : undefined}
                      error={fields.includes(months) ? t('Nhập % từ 0 đến 99,99.') : undefined}
                    >
                      {({ id, describedBy, invalid: fieldInvalid }) => (
                        <Input
                          id={id}
                          appearance="desktop"
                          inputMode="decimal"
                          maxLength={5}
                          value={draft.discounts[months]}
                          aria-describedby={describedBy}
                          aria-invalid={fieldInvalid}
                          disabled={busy}
                          onChangeText={(value) =>
                            changeDraft(plan.code, { ...draft, discounts: { ...draft.discounts, [months]: value } })
                          }
                        />
                      )}
                    </Field>
                    <Text fontWeight="600" aria-label={t('Tổng giá kỳ {0} tháng', months)}>
                      {amount == null ? '—' : money.format(amount)}
                    </Text>
                  </YStack>
                );
              })}
            </FormGrid>
          </FormPanel>
        );
      })}
      {error && <Text role="alert">{message(requestError(error))}</Text>}
      <XStack gap={12} alignItems="center" justifyContent="space-between" flexWrap="wrap">
        <Text role="status" muted>
          {saved ? t('Đã lưu bảng giá.') : changes.length && preview.isFetching ? t('Đang tính giá xem trước…') : ''}
        </Text>
        <XStack gap={12} flexWrap="wrap">
          {error && (
            <Button intent="outline" disabled={busy} onPress={() => reloadPrices.mutate()}>
              {t('Tải lại bảng giá')}
            </Button>
          )}
          <Button
            intent="primary"
            disabled={busy || !changes.length || !preview.isSuccess || preview.isFetching}
            onPress={() =>
              save.mutate(changes, {
                onSuccess: (published) => {
                  setPlans((current) =>
                    current.map((plan) => published.find((item) => item.code === plan.code) ?? plan),
                  );
                  setDrafts({});
                  setSaved(true);
                },
              })
            }
          >
            {t(save.isPending ? 'Đang lưu…' : 'Lưu bảng giá')}
          </Button>
        </XStack>
      </XStack>
    </YStack>
  );
}
