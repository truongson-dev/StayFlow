import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  Card,
  Field,
  Form,
  Input,
  LoadFailedState,
  LoadingSkeleton,
  SelectField,
  Stack,
  Text,
  useForm,
} from '@di/ui';
import { accommodationInputSchema, accommodationQueryOptions, type AccommodationInput } from '@repo/entities/property';
import {
  accommodationDetailsFieldErrors,
  updateAccommodationMutationOptions,
  type UpdateAccommodationDependencies,
} from '@repo/features/update-accommodation';
import { formatPhone, translateFieldErrors } from '@repo/shared/lib';
import { markText, useMobileText } from '../../../shared/lib';
import { accommodationTypeChoices, accommodationTypeLabel } from '../lib/accommodation-type';

const fields = [
  { id: 'name', label: markText('Tên khách sạn') },
  { id: 'address', label: markText('Địa chỉ') },
  { id: 'hotline', label: markText('Điện thoại') },
  { id: 'email', label: markText('Email') },
  { id: 'code', label: markText('Mã khách sạn') },
  { id: 'type', label: markText('Loại cơ sở lưu trú') },
] as const;

export function AccommodationPage({
  dependencies,
  canUpdate,
  onModeChange,
}: {
  dependencies: UpdateAccommodationDependencies;
  canUpdate: boolean;
  onModeChange: () => void;
}) {
  const { client, sessionScope, accommodationId } = dependencies;
  const { t, message, errorText } = useMobileText();
  const query = useQuery(accommodationQueryOptions(client, sessionScope, accommodationId));
  const mutation = useMutation(updateAccommodationMutationOptions(dependencies));
  const [draft, setDraft] = useState<AccommodationInput | null>(null);
  const form = useForm({
    errors: draft ? translateFieldErrors(accommodationDetailsFieldErrors(draft), message) : {},
    // Visual order of the refusable fields among the details.
    order: ['name', 'code', 'type'],
    busy: mutation.isPending,
  });
  // A stored code reads as its label and a phone in its groups (R7-android-09, R7-android-10).
  const shown = (field: (typeof fields)[number]['id'], value: string | null | undefined) =>
    !value
      ? value
      : field === 'type'
        ? t(accommodationTypeLabel(value))
        : field === 'hotline'
          ? formatPhone(value)
          : value;
  return (
    <Stack paddingHorizontal="$lg" paddingVertical={8} gap={10}>
      {query.isPending && <LoadingSkeleton variant="detail" />}
      {query.isError && (
        <ToastNotice
          tone="error"
          eventKey={query.error}
          action={{
            label: t('Tải lại thông tin'),
            onPress: () => {
              void query.refetch();
            },
          }}
        >
          {errorText(query.error)}
        </ToastNotice>
      )}
      {query.isError && !query.data && (
        <LoadFailedState message={t('Chưa tải được thông tin khách sạn.')} onRetry={() => void query.refetch()} />
      )}
      {query.data &&
        (draft ? (
          <Form
            form={form}
            onSubmit={() =>
              mutation.mutate(draft, {
                onSuccess: () => {
                  setDraft(null);
                  onModeChange();
                },
              })
            }
          >
            <Card
              padding={10}
              paddingHorizontal="$md"
              gap={8}
              borderRadius="$surface"
              backgroundColor="$mobileSurfaceBright"
            >
              <Text fontSize={14} lineHeight={18} fontWeight="600" color="$mobileTextPrimary">
                {t('Thông tin cơ bản')}
              </Text>
              {fields.map((field) => (
                <Field key={field.id} name={field.id} label={t(field.label)}>
                  {({ id, ref, invalid }) =>
                    field.id === 'type' ? (
                      // The model is one of the Console's choices, not free text (R7-android-09).
                      <SelectField
                        id={id}
                        invalid={invalid}
                        appearance="desktop"
                        accessibilityLabel={t(field.label)}
                        value={draft.type}
                        options={accommodationTypeChoices(draft.type).map((option) => ({
                          value: option.value,
                          label: t(option.label),
                        }))}
                        disabled={mutation.isPending}
                        onValueChange={(value) => {
                          mutation.reset();
                          setDraft((current) => (current ? { ...current, type: value } : null));
                        }}
                      />
                    ) : (
                      <Input
                        ref={ref as never}
                        id={id}
                        aria-invalid={invalid}
                        appearance="desktop"
                        accessibilityLabel={t(field.label)}
                        value={draft[field.id] ?? ''}
                        disabled={mutation.isPending}
                        keyboardType={
                          field.id === 'email' ? 'email-address' : field.id === 'hotline' ? 'phone-pad' : 'default'
                        }
                        autoCapitalize={field.id === 'email' ? 'none' : 'sentences'}
                        onChangeText={(value) => {
                          mutation.reset();
                          setDraft((current) => (current ? { ...current, [field.id]: value } : null));
                        }}
                      />
                    )
                  }
                </Field>
              ))}
              <Form.Submit blocked={!canUpdate && t('Bạn không có quyền thực hiện thao tác này.')}>
                {mutation.isPending ? t('Đang lưu…') : t('Lưu thay đổi')}
              </Form.Submit>
              <Button
                intent="ghost"
                disabled={mutation.isPending}
                onPress={() => {
                  mutation.reset();
                  setDraft(null);
                  onModeChange();
                }}
              >
                {t('Hủy thay đổi')}
              </Button>
            </Card>
          </Form>
        ) : (
          <>
            <Card
              padding={10}
              paddingHorizontal="$md"
              gap={8}
              borderRadius="$surface"
              backgroundColor="$mobileSurfaceBright"
            >
              <Text fontSize={14} lineHeight={18} fontWeight="600" color="$mobileTextPrimary">
                {t('Thông tin cơ bản')}
              </Text>
              {fields.map((field) => (
                <Stack
                  key={field.id}
                  gap={2}
                  minHeight={44}
                  paddingHorizontal={10}
                  paddingVertical={6}
                  borderWidth={1}
                  borderColor="$mobileSurfaceMuted"
                  borderRadius="$field"
                >
                  <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
                    {t(field.label)}
                  </Text>
                  <Text fontSize={14} lineHeight={20} color="$mobileTextPrimary">
                    {shown(field.id, query.data[field.id]) || t('Chưa cung cấp')}
                  </Text>
                </Stack>
              ))}
            </Card>
            {canUpdate && (
              <Button
                onPress={() => {
                  mutation.reset();
                  form.reset();
                  setDraft(accommodationInputSchema.parse(query.data));
                  onModeChange();
                }}
              >
                {t('Chỉnh sửa thông tin')}
              </Button>
            )}
          </>
        ))}
      {mutation.isError && (
        <ToastNotice tone="error" eventKey={mutation.error}>
          {errorText(mutation.error)}
        </ToastNotice>
      )}
      {mutation.isSuccess && <ToastNotice tone="success">{t('Đã lưu thông tin khách sạn.')}</ToastNotice>}
    </Stack>
  );
}
