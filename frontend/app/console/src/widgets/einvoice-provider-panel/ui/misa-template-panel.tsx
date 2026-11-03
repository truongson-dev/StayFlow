import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, FormPanel, StatusPill, Text, ToastNotice, XStack, YStack } from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import type { EinvoiceConfig } from '@repo/entities/configuration';
import type { ConnectionTest } from '@repo/entities/einvoice';
import { createConfigureBusinessPolicyFeature } from '@repo/features/configure-business-policy';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { ConfirmationDialog } from '@/shared/ui';
import { misaTemplateChoices, type MisaTemplateChoice } from '../lib/misa-templates';

type Dependencies = {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
};
/** Rights come from `configuration.business_policy.create|update`, as in Hotel settings. */
export type EinvoicePolicyRights = { create: boolean; update: boolean };

/**
 * The templates MISA issued to the hotel, from the connection test just run. Choosing one saves its exact serial
 * and template into `einvoice.config` after confirmation; invoices already drafted
 * keep the pair they were drafted with.
 */
export function MisaTemplatePanel({
  policy,
  stored,
  templates,
  rights,
  ...deps
}: Dependencies & {
  /** `einvoice.config` as it applies now; `stored` once the hotel saved its own. */
  policy: EinvoiceConfig;
  stored: boolean;
  templates: ConnectionTest['templates'];
  rights: EinvoicePolicyRights;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const feature = useMemo(
    () =>
      createConfigureBusinessPolicyFeature(
        {
          client: deps.client,
          queryClient,
          accommodationId: deps.accommodationId,
          sessionScope: deps.sessionScope,
          getSessionScope: deps.getScope,
        },
        'einvoice.config',
      ),
    [deps.client, deps.accommodationId, deps.sessionScope, deps.getScope, queryClient],
  );
  useEffect(() => () => feature.reset(), [feature]);
  const save = useMutation(stored ? feature.updateMutationOptions : feature.createMutationOptions);
  const [chosen, setChosen] = useState<{ choice: MisaTemplateChoice }>();
  const [saved, setSaved] = useState(false);
  const canSave = stored ? rights.update : rights.create;
  const busy = save.isPending;
  const failure = save.error;
  const choices = misaTemplateChoices(templates, policy);
  function close() {
    if (busy) return;
    feature.reset();
    save.reset();
    setChosen(undefined);
  }
  return (
    <FormPanel title={t('Mẫu hóa đơn MISA cấp cho khách sạn')}>
      <Text muted>
        {t('Hóa đơn mới dùng ký hiệu và mẫu số đang chọn; hóa đơn đã tạo vẫn giữ ký hiệu, mẫu số lúc tạo.')}
      </Text>
      <YStack gap={12}>
        {choices.map((choice) => (
          <XStack
            key={`${choice.serial}|${choice.template}`}
            gap={12}
            alignItems="center"
            justifyContent="space-between"
            flexWrap="wrap"
          >
            <YStack gap={2} flexShrink={1} minWidth={0}>
              <Text fontWeight="600">{`${choice.serial || '—'} · ${choice.template || '—'}`}</Text>
              {choice.name && <Text muted>{choice.name}</Text>}
            </YStack>
            {choice.current ? (
              <StatusPill tone="success" compact>
                {t('Đang dùng')}
              </StatusPill>
            ) : !choice.value ? (
              <Text muted>{t('MISA chưa trả đủ ký hiệu và mẫu số')}</Text>
            ) : canSave ? (
              <Button
                intent="outline"
                disabled={busy || !!chosen}
                onPress={() => {
                  setSaved(false);
                  setChosen({ choice });
                }}
              >
                {t('Dùng ký hiệu này')}
              </Button>
            ) : null}
          </XStack>
        ))}
      </YStack>
      {saved && <ToastNotice tone="success">{t('Đã lưu thay đổi.')}</ToastNotice>}
      {chosen?.choice.value && (
        <ConfirmationDialog
          title={t('Dùng ký hiệu {0} · mẫu số {1}', chosen.choice.serial, chosen.choice.template)}
          description={t(
            'Hóa đơn mới dùng ký hiệu và mẫu số đang chọn; hóa đơn đã tạo vẫn giữ ký hiệu, mẫu số lúc tạo.',
          )}
          busy={busy}
          confirmLabel={t('Xác nhận')}
          error={failure ? message(requestError(failure)) : undefined}
          onConfirm={() =>
            save.mutate(
              { value: chosen.choice.value! },
              {
                onSuccess: () => {
                  setSaved(true);
                  setChosen(undefined);
                },
              },
            )
          }
          onClose={close}
        />
      )}
    </FormPanel>
  );
}
