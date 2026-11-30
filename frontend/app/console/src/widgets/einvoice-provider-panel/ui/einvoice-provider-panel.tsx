import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Checkbox,
  DetailList,
  FormField,
  FormGrid,
  FormPanel,
  Label,
  StatusPill,
  Text,
  XStack,
  YStack,
  Form,
  useForm,
} from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import { translateFieldErrors } from '@repo/shared/lib';
import { configurationDetailQueryOptions, type EinvoiceConfig } from '@repo/entities/configuration';
import { einvoiceProviderQueryOptions, type ConnectionTest, type EinvoiceProvider } from '@repo/entities/einvoice';
import {
  createConfigureEinvoiceProviderFeature,
  einvoiceProviderFieldErrors,
  einvoiceProviderFieldOrder,
  einvoiceProviderOtpFieldErrors,
  type EinvoiceProviderInput,
} from '@repo/features/configure-einvoice-provider';
import { useConsoleText } from '@/shared/i18n';
import { requestError, useActiveScope } from '@/shared/lib';
import { SectionSaveBar, VerificationDialog } from '@/shared/ui';
import { providerStatus } from '../lib/provider-status';
import { MisaTemplatePanel, type EinvoicePolicyRights } from './misa-template-panel';

type Dependencies = {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
};
type Outcome = { kind: 'saved' } | { kind: 'tested'; result: ConnectionTest };

const issueModeLabels: Record<EinvoiceConfig['issueMode'], string> = {
  MANUAL_DRAFT: 'Lập nháp, phát hành thủ công',
  PROVIDER_API: 'Phát hành qua nhà cung cấp',
};
const providerModeLabels: Record<EinvoiceConfig['providerMode'], string> = {
  SANDBOX: 'Thử nghiệm',
  PRODUCTION: 'Chính thức',
};

/**
 * MISA connection of the hotel (`einvoice.provider.manage`); saving and testing are confirmed with an email code.
 * The status card above it says how invoices are issued now (`einvoice.config`, when the caller may read
 * policies) and what the connection is known to be. A successful test lists the templates MISA issued to the
 * hotel, so the serial and template of new invoices can be taken from MISA instead of typed in Hotel settings.
 */
export function EinvoiceProviderPanel({
  canSave,
  canReadPolicy,
  policyRights,
  ...deps
}: Dependencies & { canSave: boolean; canReadPolicy: boolean; policyRights: EinvoicePolicyRights }) {
  const { t, message } = useConsoleText();
  const getScope = useActiveScope(deps.getScope);
  const query = useQuery(einvoiceProviderQueryOptions(deps));
  const policy = useQuery({
    ...configurationDetailQueryOptions(
      deps.client,
      deps.sessionScope,
      deps.accommodationId,
      'business-policies',
      'einvoice.config',
    ),
    enabled: canReadPolicy,
  });
  // Kept above the form: a save refetches the connection and remounts the form with blank secrets.
  const [outcome, setOutcome] = useState<Outcome>();
  if (query.isPending) return <Text muted>{t('Đang tải kết nối MISA…')}</Text>;
  if (query.isError)
    return (
      <>
        <ToastNotice
          tone="error"
          eventKey={query.error}
          action={{ label: t('Thử lại'), onPress: () => void query.refetch() }}
        >
          {message(requestError(query.error))}
        </ToastNotice>
        <LoadFailedState message={t('Chưa tải được kết nối MISA.')} onRetry={() => void query.refetch()} />
      </>
    );
  const config = policy.data?.value ?? null;
  const tested = outcome?.kind === 'tested' && outcome.result.connected ? outcome.result.templates : [];
  const status = providerStatus(query.data, outcome?.kind === 'tested' ? outcome.result : undefined, config);
  const statusPill = (
    <StatusPill tone={status.tone} compact>
      {t(status.label)}
    </StatusPill>
  );
  return (
    <YStack gap={24}>
      <FormPanel title={t('Tình trạng phát hành')} aside={statusPill}>
        <DetailList
          labelWidth={200}
          items={[
            ...(config
              ? ([
                  [t('Cách phát hành'), t(issueModeLabels[config.issueMode])],
                  [t('Môi trường nhà cung cấp'), t(providerModeLabels[config.providerMode])],
                ] as const)
              : []),
            [t('Kết nối MISA'), t(status.label)],
          ]}
        />
        {status.note && <Text muted>{t(status.note)}</Text>}
      </FormPanel>
      <ProviderForm
        key={query.data?.updatedAt ?? 'new'}
        {...deps}
        getScope={getScope}
        provider={query.data}
        canSave={canSave}
        outcome={outcome}
        onOutcome={setOutcome}
      />
      {config && tested.length > 0 && (
        <MisaTemplatePanel
          {...deps}
          getScope={getScope}
          policy={config}
          stored={policy.data?.stored ?? false}
          templates={tested}
          rights={policyRights}
        />
      )}
    </YStack>
  );
}

function ProviderForm({
  provider,
  canSave,
  outcome,
  onOutcome: setOutcome,
  ...deps
}: Dependencies & {
  provider: EinvoiceProvider | null;
  canSave: boolean;
  outcome: Outcome | undefined;
  onOutcome: (outcome: Outcome | undefined) => void;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const feature = useMemo(
    () =>
      createConfigureEinvoiceProviderFeature({
        client: deps.client,
        queryClient,
        sessionScope: deps.sessionScope,
        getScope: deps.getScope,
        accommodationId: deps.accommodationId,
      }),
    [deps.client, deps.sessionScope, deps.getScope, deps.accommodationId, queryClient],
  );
  useEffect(() => () => feature.reset(), [feature]);
  // A new connection starts switched off: save it, test it, then switch issuing through MISA on.
  const baseline = useMemo<EinvoiceProviderInput>(
    () => ({
      endpoint: provider?.endpoint ?? '',
      enabled: provider?.enabled ?? false,
      taxCode: provider?.taxCode ?? '',
      username: provider?.username ?? '',
      clientId: '',
      clientSecret: '',
      password: '',
    }),
    [provider],
  );
  const [form, setForm] = useState<EinvoiceProviderInput>(baseline);
  const [revision, setRevision] = useState(0);
  const dirty = (Object.keys(baseline) as (keyof EinvoiceProviderInput)[]).some((key) => {
    const current = form[key];
    const original = baseline[key];
    return typeof current === 'string' && typeof original === 'string'
      ? current.trim() !== original.trim()
      : current !== original;
  });
  const [dialog, setDialog] = useState<{ kind: 'save'; step: 'confirm' | 'code' }>();
  const [code, setCode] = useState('');
  const requestSave = useMutation(feature.requestSaveMutationOptions);
  const requestTest = useMutation(feature.testMutationOptions);
  const confirm = useMutation(feature.confirmMutationOptions);
  const busy = requestSave.isPending || requestTest.isPending || confirm.isPending;
  const validation = useForm({
    errors: translateFieldErrors(einvoiceProviderFieldErrors(form, !!provider?.hasSecret), message),
    order: einvoiceProviderFieldOrder,
    busy: busy || !!dialog,
  });
  const failure = requestSave.error ?? requestTest.error ?? confirm.error;
  const edit = (change: Partial<EinvoiceProviderInput>) => {
    setOutcome(undefined);
    setForm((current) => ({ ...current, ...change }));
  };
  function close() {
    if (busy) return;
    feature.reset();
    requestSave.reset();
    requestTest.reset();
    confirm.reset();
    setCode('');
    setDialog(undefined);
  }
  const text = (field: 'endpoint' | 'taxCode' | 'username', label: string, placeholder?: string) => (
    <FormField
      appearance="plain"
      required
      label={label}
      name={field}
      placeholder={placeholder}
      initialValue={form[field]}
      disabled={!canSave}
      onChange={(value) => edit({ [field]: value })}
    />
  );
  const secret = (field: 'clientId' | 'clientSecret' | 'password', label: string) => (
    <FormField
      appearance="plain"
      type={field === 'clientId' ? 'text' : 'password'}
      label={label}
      name={field}
      placeholder={provider?.hasSecret ? t('Để trống để giữ giá trị đã lưu') : undefined}
      disabled={!canSave}
      onChange={(value) => edit({ [field]: value })}
    />
  );
  // The test always uses the saved connection, so it is offered only while the form shows exactly that.
  const footer = !canSave ? undefined : dirty ? (
    <SectionSaveBar
      busy={busy || !!dialog}
      saveLabel={t('Lưu kết nối')}
      onDiscard={() => {
        setOutcome(undefined);
        setForm(baseline);
        setRevision((count) => count + 1);
        validation.reset();
      }}
      onSave={() => validation.submit(() => setDialog({ kind: 'save', step: 'confirm' }))}
    />
  ) : provider ? (
    <Button
      intent="outline"
      disabled={busy}
      onPress={() => requestTest.mutate(undefined, { onSuccess: (result) => setOutcome({ kind: 'tested', result }) })}
    >
      {t('Kiểm tra kết nối')}
    </Button>
  ) : undefined;
  return (
    <Form form={validation} onSubmit={() => setDialog({ kind: 'save', step: 'confirm' })}>
      <FormPanel title={t('Kết nối MISA meInvoice')} footer={footer}>
        <Text muted>{t('Thông tin đăng nhập được mã hóa và không bao giờ hiển thị lại.')}</Text>
        <FormGrid key={revision} responsive>
          {text('endpoint', t('Địa chỉ API'), 'https://')}
          {text('taxCode', t('Mã số thuế người bán'))}
          {text('username', t('Tên đăng nhập'))}
          {secret('clientId', t('Mã ứng dụng (Client ID)'))}
          {secret('clientSecret', t('Khóa ứng dụng (Client secret)'))}
          {secret('password', t('Mật khẩu'))}
        </FormGrid>
        <XStack gap={10} alignItems="center">
          <Checkbox
            id="einvoice-provider-enabled"
            checked={form.enabled}
            disabled={!canSave}
            onCheckedChange={(next) => edit({ enabled: next === true })}
          />
          <Label htmlFor="einvoice-provider-enabled" fontSize={13} cursor={canSave ? 'pointer' : 'not-allowed'}>
            {t('Phát hành hóa đơn qua MISA')}
          </Label>
        </XStack>
        {outcome?.kind === 'saved' && <ToastNotice tone="success">{t('Đã lưu kết nối MISA.')}</ToastNotice>}
        {outcome?.kind === 'tested' && (
          <ToastNotice tone={outcome.result.connected ? 'success' : 'error'} eventKey={outcome}>
            {outcome.result.connected ? t('Kết nối MISA thành công') : t('Không kết nối được MISA')}
            {outcome.result.templates.length
              ? outcome.result.templates.map((item) => `${item.serial} · ${item.template} · ${item.name}`).join('\n')
              : t('MISA không trả về mẫu hóa đơn nào.')}
          </ToastNotice>
        )}
        {dialog && (
          <VerificationDialog
            title={dialog.kind === 'save' ? t('Lưu kết nối MISA') : t('Kiểm tra kết nối MISA')}
            description={t('Xác nhận bằng mã gửi tới email trước khi dùng thông tin kết nối MISA.')}
            verifying={dialog.step === 'code'}
            hasProof={feature.hasProof()}
            busy={busy}
            confirming={confirm.isPending}
            code={code}
            onCodeChange={setCode}
            codeError={translateFieldErrors(einvoiceProviderOtpFieldErrors(code), message).code}
            codeLabel={t('Mã xác minh')}
            confirmLabel={t('Xác nhận')}
            requestLabel={t('Gửi mã xác minh')}
            error={failure ? message(requestError(failure, { verification: true })) : undefined}
            onRequestCode={() => {
              confirm.reset();
              setCode('');
              const next = () => setDialog({ kind: dialog.kind, step: 'code' });
              requestSave.mutate(form, { onSuccess: next });
            }}
            onConfirm={() =>
              confirm.mutate(code, {
                onSuccess: () => {
                  setOutcome({ kind: 'saved' });
                  setDialog(undefined);
                  setCode('');
                },
              })
            }
            onClose={close}
          />
        )}
      </FormPanel>
    </Form>
  );
}
