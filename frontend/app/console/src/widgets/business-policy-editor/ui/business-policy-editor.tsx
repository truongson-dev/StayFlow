import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  ClipboardPen,
  StatusPill,
  Text,
  YStack,
  FormScope,
  useForm,
} from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import { configurationListQueryOptions, type ConfigurationEntry } from '@repo/entities/configuration';
import {
  businessPolicyFieldErrors,
  createConfigureBusinessPolicyFeature,
} from '@repo/features/configure-business-policy';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import {
  ConfirmationDialog,
  HotelSettingsSection,
  HotelSettingsReadGroup,
  HotelSettingsFormGroup,
  HotelSettingsActions,
  useHotelSettingsEditGuard,
} from '@/shared/ui';
import {
  draftChanged,
  draftOf,
  policySections,
  rawValueOf,
  valueOf,
  type PolicyDraft,
  type PolicySection,
  type PolicyField,
} from '../lib/policy-form';
import { PolicyFields } from './policy-fields';

type Dependencies = {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
};
/** Rights come from `configuration.business_policy.create|update`; the Owner holds both. */
export type BusinessPolicyRights = { create: boolean; update: boolean };

export function BusinessPolicyEditor({ rights, ...deps }: Dependencies & { rights: BusinessPolicyRights }) {
  const { t, message } = useConsoleText();
  const list = useQuery(
    configurationListQueryOptions(deps.client, deps.sessionScope, deps.accommodationId, 'business-policies'),
  );
  if (list.isPending) return <Text muted>{t('Đang tải cấu hình nghiệp vụ…')}</Text>;
  if (list.isError)
    return (
      <>
        <ToastNotice
          tone="error"
          eventKey={list.error}
          action={{ label: t('Thử lại'), onPress: () => void list.refetch() }}
        >
          {message(requestError(list.error))}
        </ToastNotice>
        <LoadFailedState message={t('Chưa tải được cấu hình nghiệp vụ.')} onRetry={() => void list.refetch()} />
      </>
    );
  return (
    <YStack gap={0}>
      {policySections.map((section) => {
        const entry = list.data.find((item) => item.key === section.key);
        return entry?.value ? (
          <PolicyForm
            key={section.key}
            {...deps}
            section={section}
            entry={entry}
            canSave={entry.stored ? rights.update : rights.create}
          />
        ) : null;
      })}
    </YStack>
  );
}

function PolicyForm({
  section,
  entry,
  canSave,
  ...deps
}: Dependencies & { section: PolicySection; entry: ConfigurationEntry; canSave: boolean }) {
  const { t, message, intl } = useConsoleText();
  const requestEdit = useHotelSettingsEditGuard();
  const queryClient = useQueryClient();
  // The stored (or default) value; after a save the list refetches and the new value becomes the baseline.
  const baseline = useMemo(() => draftOf(section, entry.value ?? {}, intl), [section, entry.value, intl]);
  const [draft, setDraft] = useState<PolicyDraft>(baseline);
  // Undo remounts the uncontrolled fields so they show the baseline again.
  const [revision, setRevision] = useState(0);
  const [dialog, setDialog] = useState<'closed' | 'confirm' | 'code'>('closed');
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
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
        section.key,
      ),
    [deps.client, deps.accommodationId, deps.sessionScope, deps.getScope, queryClient, section.key],
  );
  useEffect(() => () => feature.reset(), [feature]);
  const save = useMutation(entry.stored ? feature.updateMutationOptions : feature.createMutationOptions);
  const value = valueOf(section, draft);
  const busy = save.isPending;
  const dirty = editing && draftChanged(section, draft, baseline);
  const edit = (name: string, next: string | boolean) => {
    setSaved(false);
    setDraft((current) => ({ ...current, [name]: next }));
  };
  function close() {
    if (busy) return;
    feature.reset();
    save.reset();
    setDialog('closed');
  }
  const groups = section.groups
    ? section.groups.map((group) => ({
        title: group.title,
        fields: section.fields.filter((field) => group.fields.includes(field.name)),
      }))
    : [{ title: undefined, fields: section.fields }];
  // Fields in the order they are shown: the first refused one takes focus when Save is pressed.
  const order = groups.flatMap((group) => group.fields.map((field) => field.name));
  const form = useForm({
    errors: translateFieldErrors(businessPolicyFieldErrors(section.key, rawValueOf(section, draft), order), message),
    order,
    busy,
    dirty,
  });
  const displayValue = (field: PolicyField, current: string | boolean | undefined) => {
    if (field.kind === 'choice')
      return t(field.options.find((option) => option.value === current)?.label ?? 'Chưa chọn');
    if (field.kind === 'boolean') return t(current === true ? 'Bật' : 'Tắt');
    if (current === '' || current == null) return '—';
    return `${String(current)}${field.kind === 'number' ? ` ${t(field.unit)}` : field.kind === 'money' ? ' ₫' : ''}`;
  };
  const failure = save.error;
  return (
    <HotelSettingsSection
      editing={editing}
      dirty={dirty}
      busy={busy || dialog !== 'closed'}
      onCloseEdit={() => {
        setDraft(baseline);
        setRevision((current) => current + 1);
        setEditing(false);
        save.reset();
        form.reset();
      }}
      isDefault={entry.source === 'DEFAULT'}
      isCustomized={entry.source === 'STORED'}
      id={section.key}
      title={t(section.title)}
      group={
        section.key.startsWith('task.')
          ? 'operations'
          : section.key.startsWith('stay.') || section.key === 'booking.hold'
            ? 'stay'
            : 'finance'
      }
      description={t(section.description)}
      actions={
        canSave && !editing ? (
          <Button
            intent="ghost"
            compactAction
            onPress={() => {
              if (!requestEdit(section.key)) return;
              setDraft(baseline);
              setRevision((current) => current + 1);
              setSaved(false);
              setEditing(true);
            }}
          >
            <ClipboardPen size={16} color="$actionTextThemed" />
            <Text fontSize={13} lineHeight={18} fontWeight="500" color="inherit">
              {t('Chỉnh sửa')}
            </Text>
          </Button>
        ) : undefined
      }
      aside={
        dirty ? (
          <StatusPill tone="warning" compact>
            {t('Có thay đổi chưa lưu.')}
          </StatusPill>
        ) : undefined
      }
      footer={
        canSave && editing ? (
          <HotelSettingsActions
            cancelLabel={t('Hủy')}
            saveLabel={t('Lưu thay đổi')}
            busy={busy || dialog !== 'closed'}
            saveDisabled={!dirty}
            onCancel={() => {
              setDraft(baseline);
              setRevision((current) => current + 1);
              setEditing(false);
              save.reset();
              form.reset();
            }}
            onSave={() => form.submit(() => setDialog('confirm'))}
          />
        ) : undefined
      }
    >
      {groups.map((group) =>
        editing ? (
          <HotelSettingsFormGroup key={group.title ?? section.key} title={group.title ? t(group.title) : undefined}>
            <FormScope form={form}>
              <PolicyFields
                key={revision}
                sectionKey={section.key}
                fields={group.fields}
                draft={draft}
                disabled={busy || !canSave || dialog !== 'closed'}
                onEdit={edit}
              />
            </FormScope>
          </HotelSettingsFormGroup>
        ) : (
          <HotelSettingsReadGroup
            key={group.title ?? section.key}
            title={group.title ? t(group.title) : undefined}
            rows={group.fields.map((field) => ({
              label: t(field.label),
              value:
                field.kind === 'boolean' ? (
                  <StatusPill tone={baseline[field.name] === true ? 'info' : 'neutral'} compact>
                    {displayValue(field, baseline[field.name])}
                  </StatusPill>
                ) : (
                  displayValue(field, baseline[field.name])
                ),
            }))}
          />
        ),
      )}
      {saved && <ToastNotice tone="success">{t('Đã lưu thay đổi.')}</ToastNotice>}
      {dialog !== 'closed' && value && (
        <ConfirmationDialog
          title={t(section.title)}
          description={t('Xác nhận thay đổi')}
          busy={busy}
          confirmLabel={t('Xác nhận')}
          error={failure ? message(requestError(failure)) : undefined}
          onConfirm={() =>
            save.mutate(
              { value },
              {
                onSuccess: () => {
                  setSaved(true);
                  setDialog('closed');
                  setEditing(false);
                },
              },
            )
          }
          onClose={close}
        />
      )}
    </HotelSettingsSection>
  );
}
