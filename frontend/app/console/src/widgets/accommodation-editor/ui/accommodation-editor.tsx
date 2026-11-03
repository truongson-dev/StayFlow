import { useState } from 'react';
import type { HttpClient } from '@repo/shared/api';
import type { Accommodation } from '@repo/entities/property';
import { ToastNotice, StatusPill, Button, ClipboardPen, Text } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import {
  HotelSettingsSection,
  HotelSettingsReadGroup,
  HotelSettingsField,
  HotelSettingsInput,
  HotelSettingsSelect,
  HotelSettingsFormGroup,
  HotelSettingsActions,
  useHotelSettingsEditGuard,
} from '@/shared/ui';
import { useAccommodationForm, type AccommodationInput } from '../model/use-accommodation-form';

export function AccommodationEditor({
  client,
  sessionScope,
  getScope,
  accommodation,
  readOnly = false,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodation: Accommodation;
  /** Staff without `property.accommodation.update` see the details without saving. */
  readOnly?: boolean;
}) {
  const { t, message } = useConsoleText();
  const requestEdit = useHotelSettingsEditGuard();
  const form = useAccommodationForm({ client, sessionScope, getScope, accommodation });
  const { input, mutation } = form;
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  const update = (key: keyof AccommodationInput, value: string) => {
    setSaved(false);
    form.update(key, value);
  };
  const field = (key: keyof AccommodationInput, label: string, hint?: string) => (
    <HotelSettingsField label={label} hint={hint}>
      {({ id, describedBy, invalid }) => (
        <HotelSettingsInput
          textAlign="left"
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          disabled={readOnly || mutation.isPending}
          value={input[key]}
          onChangeText={(value) => update(key, value)}
        />
      )}
    </HotelSettingsField>
  );
  const choice = (key: 'type' | 'timeZone', label: string, options: readonly { value: string; label: string }[]) => (
    <HotelSettingsField label={label}>
      {({ id, describedBy, invalid }) => (
        <HotelSettingsSelect
          id={id}
          appearance="desktop"
          accessibilityLabel={label}
          describedBy={describedBy}
          invalid={invalid}
          disabled={readOnly || mutation.isPending}
          value={input[key]}
          options={options}
          onValueChange={(value) => update(key, value)}
        />
      )}
    </HotelSettingsField>
  );
  return (
    <HotelSettingsSection
      editing={editing}
      dirty={form.dirty}
      busy={mutation.isPending}
      onCloseEdit={() => {
        form.discard();
        mutation.reset();
        setEditing(false);
      }}
      id="information"
      group="general"
      title={t('Thông tin khách sạn')}
      actions={
        !readOnly && !editing ? (
          <Button
            intent="ghost"
            compactAction
            onPress={() => {
              if (!requestEdit('information')) return;
              form.discard();
              mutation.reset();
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
        editing && form.dirty ? (
          <StatusPill tone="warning" compact>
            {t('Có thay đổi chưa lưu.')}
          </StatusPill>
        ) : undefined
      }
      footer={
        !readOnly && editing ? (
          <HotelSettingsActions
            cancelLabel={t('Hủy')}
            saveLabel={t('Lưu thay đổi')}
            saveDisabled={!form.dirty}
            busy={mutation.isPending}
            onCancel={() => {
              form.discard();
              mutation.reset();
              setEditing(false);
            }}
            onSave={() =>
              mutation.mutate(form.submitted(), {
                onSuccess: () => {
                  setSaved(true);
                  setEditing(false);
                },
              })
            }
          />
        ) : undefined
      }
    >
      {editing ? (
        <HotelSettingsFormGroup key={form.revision}>
          {field('name', t('Tên khách sạn'))}
          {field('code', t('Mã khách sạn'))}
          {choice(
            'type',
            t('Mô hình'),
            form.models.map((option) => ({ ...option, label: t(option.label) })),
          )}
          {field('address', t('Địa chỉ'))}
          {field('email', t('Email'))}
          {field('hotline', t('Hotline'))}
          {choice('timeZone', t('Múi giờ'), form.zones)}
        </HotelSettingsFormGroup>
      ) : (
        <HotelSettingsReadGroup
          rows={[
            { label: t('Tên khách sạn'), value: accommodation.name },
            { label: t('Mã khách sạn'), value: accommodation.code },
            {
              label: t('Mô hình'),
              value: t(form.models.find((option) => option.value === accommodation.type)?.label ?? accommodation.type),
            },
            { label: t('Địa chỉ'), value: accommodation.address || '—' },
            { label: t('Email'), value: accommodation.email || '—' },
            { label: t('Hotline'), value: accommodation.hotline || '—' },
            { label: t('Múi giờ'), value: accommodation.timeZone },
          ]}
        />
      )}
      {saved && <ToastNotice tone="success">{t('Đã lưu thay đổi.')}</ToastNotice>}
      {mutation.isError && (
        <ToastNotice tone="error" eventKey={mutation.error}>
          {message(requestError(mutation.error))}
        </ToastNotice>
      )}
    </HotelSettingsSection>
  );
}
