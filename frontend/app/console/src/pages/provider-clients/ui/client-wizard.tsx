import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import type { Accommodation } from '@repo/entities/property';
import {
  clientFieldErrors,
  clientFieldOrder,
  type ClientField,
  createAccommodationMutationOptions,
} from '@repo/features/create-accommodation';
import { translateFieldErrors } from '@repo/shared/lib';
import {
  ToastNotice,
  Button,
  Field,
  Text,
  XStack,
  YStack,
  FormGrid,
  FormField,
  PasswordInput,
  DescriptionGrid,
  RadioChoice,
  Form,
  useForm,
} from '@di/ui';
import { ChoiceField, ConsoleSurface, StepSidebar, WizardLayout, InfoStrip } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';
import { ownerOptions } from '../lib/owner-contact';
import { accommodationModelLabel, accommodationModelOptions, requestError } from '@/shared/lib';
import { useExistingLoginNotice } from '@/shared/ui';

export function ClientWizard({
  client,
  sessionScope,
  getScope,
  hotels,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  hotels: Accommodation[];
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [step, setStep] = useState(1);
  const [contact, setContact] = useState(false);
  const [existing, setExisting] = useState(false);
  const [hotel, setHotel] = useState({
    name: '',
    code: '',
    type: 'hotel',
    address: '',
    hotline: '',
    email: '',
  });
  const [customer, setCustomer] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
  });
  const [ownerId, setOwnerId] = useState('');
  const queryClient = useQueryClient();
  const noticeExistingLogin = useExistingLoginNotice();
  const mutation = useMutation(
    createAccommodationMutationOptions({
      client,
      queryClient,
      sessionScope,
      getScope,
    }),
  );
  const owners = ownerOptions(hotels);
  const input = {
    accommodation: hotel,
    ...(existing ? { ownerId } : { customer }),
  };
  const steps = ['hotel', 'owner', 'confirm'] as const;
  // "Tiếp tục" checks only the current step's fields; the problems show on them (no summary).
  const form = useForm({
    errors: translateFieldErrors(clientFieldErrors(input), message),
    order: clientFieldOrder,
    busy: mutation.isPending,
    steps: {
      order: steps,
      current: steps[step - 1]!,
      onStep: (next) => setStep(steps.indexOf(next) + 1),
      fields: {
        hotel: ['name', 'code', 'type'],
        owner: ['ownerId', 'ownerName', 'ownerEmail', 'ownerPhone', 'ownerPassword'],
        confirm: [],
      },
    },
  });
  const field = (
    label: string,
    // Hotline and hotel email are free text the request never refuses, so they name no form field.
    name: ClientField | undefined,
    value: string,
    onChange: (value: string) => void,
    required = false,
    type?: 'email',
  ) => (
    <FormField
      appearance="comfortable"
      label={label}
      name={name}
      initialValue={value}
      onChange={onChange}
      required={required}
      type={type}
      disabled={mutation.isPending}
    />
  );
  return (
    <Form
      form={form}
      onSubmit={() =>
        mutation.mutate(input, {
          onSuccess: (created) => {
            noticeExistingLogin(created);
            onClose();
          },
        })
      }
    >
      <YStack width="100%" maxWidth={1120} alignSelf="center" gap={20}>
        {/* The shell header already carries "Đối tác / Khách hàng" and the "Tạo khách sạn" title. */}
        <XStack gap={12} alignItems="center" justifyContent="space-between" flexWrap="wrap">
          <Button intent="ghost" disabled={mutation.isPending} onPress={onClose}>
            {t('← Quay lại khách hàng')}
          </Button>
        </XStack>
        <WizardLayout
          sidebar={
            <StepSidebar
              step={step}
              steps={[
                { title: t('Khách sạn'), description: t('Thông tin cơ sở lưu trú') },
                { title: t('Chủ khách sạn'), description: t('Tài khoản chủ sở hữu') },
                { title: t('Xác nhận'), description: t('Kiểm tra và hoàn tất') },
              ]}
              onChange={(n) => {
                if (n < step && !mutation.isPending) setStep(n);
              }}
            />
          }
        >
          <ConsoleSurface padding={24}>
            <YStack key={step} gap={24}>
              <YStack gap={8}>
                <Text role="heading" aria-level={2} fontSize={24} fontWeight="700">
                  {step === 1
                    ? t('Thông tin khách sạn')
                    : step === 2
                      ? t('Chủ khách sạn')
                      : t('Xác nhận tạo khách sạn')}
                </Text>
                <Text muted>
                  {step === 3 ? t('Kiểm tra thông tin trước khi hoàn tất.') : t('Các trường có dấu * là bắt buộc.')}
                </Text>
              </YStack>
              {step === 1 && (
                <>
                  {field(t('Tên khách sạn'), 'name', hotel.name, (name) => setHotel({ ...hotel, name }), true)}
                  <FormGrid gap={16}>
                    <FormField
                      appearance="comfortable"
                      label={t('Mã khách sạn')}
                      name="code"
                      initialValue={hotel.code}
                      hint={t('Mã riêng để nhận diện khách sạn.')}
                      onChange={(code) => setHotel({ ...hotel, code })}
                      required
                    />
                    <ChoiceField
                      label={t('Mô hình')}
                      name="type"
                      required
                      value={hotel.type}
                      onValueChange={(type) => setHotel({ ...hotel, type })}
                      options={accommodationModelOptions.map((option) => ({ ...option, label: t(option.label) }))}
                    />
                  </FormGrid>
                  <FormField
                    appearance="comfortable"
                    label={t('Địa chỉ')}
                    placeholder={t('Số nhà, đường, phường/xã, tỉnh/thành phố')}
                    initialValue={hotel.address}
                    onChange={(address) => setHotel({ ...hotel, address })}
                    multiline
                  />
                  <Button intent="ghost" alignSelf="flex-start" onPress={() => setContact(!contact)}>
                    {contact ? t('Ẩn thông tin liên hệ') : t('+ Thêm thông tin liên hệ (không bắt buộc)')}
                  </Button>
                  {contact && (
                    <FormGrid gap={16}>
                      {field(t('Hotline'), undefined, hotel.hotline, (hotline) => setHotel({ ...hotel, hotline }))}
                      {field(
                        t('Email khách sạn'),
                        undefined,
                        hotel.email,
                        (email) => setHotel({ ...hotel, email }),
                        false,
                        'email',
                      )}
                    </FormGrid>
                  )}
                  <InfoStrip>{t('Tiếp theo: thiết lập tài khoản chủ khách sạn.')}</InfoStrip>
                </>
              )}
              {step === 2 && (
                <>
                  <Text muted>{t('Tạo tài khoản mới hoặc chọn chủ khách sạn đang là khách hàng của bạn.')}</Text>
                  <FormGrid gap={16}>
                    {[false, true].map((value) => (
                      <YStack
                        key={String(value)}
                        padding={16}
                        borderWidth={1}
                        borderColor={existing === value ? '$primary' : '$borderColor'}
                        backgroundColor={existing === value ? '$subtle' : '$background'}
                        borderRadius={8}
                      >
                        <RadioChoice
                          selected={existing === value}
                          label={value ? t('Chọn tài khoản có sẵn') : t('Tạo tài khoản mới')}
                          onSelect={() => setExisting(value)}
                        />
                      </YStack>
                    ))}
                  </FormGrid>
                  {existing ? (
                    <ChoiceField
                      label={t('Chủ khách sạn hiện có')}
                      name="ownerId"
                      required
                      value={ownerId}
                      onValueChange={setOwnerId}
                      options={[
                        {
                          value: '',
                          label: t('Chọn chủ khách sạn theo khách sạn đang sở hữu'),
                        },
                        ...owners,
                      ]}
                    />
                  ) : (
                    <>
                      <FormGrid gap={16}>
                        {field(
                          t('Họ và tên'),
                          'ownerName',
                          customer.name,
                          (name) => setCustomer({ ...customer, name }),
                          true,
                        )}
                        {field(
                          t('Email đăng nhập'),
                          'ownerEmail',
                          customer.email,
                          (email) => setCustomer({ ...customer, email }),
                          true,
                          'email',
                        )}
                      </FormGrid>
                      <FormGrid gap={16}>
                        {field(t('Số điện thoại'), 'ownerPhone', customer.phone, (phone) =>
                          setCustomer({ ...customer, phone }),
                        )}
                        <Field
                          label={t('Mật khẩu ban đầu')}
                          name="ownerPassword"
                          required
                          hint={t('6–128 ký tự, có chữ và số. Chủ khách sạn có thể đổi sau khi đăng nhập.')}
                        >
                          {({ id, describedBy, invalid }) => (
                            <PasswordInput
                              id={id}
                              appearance="comfortable"
                              aria-describedby={describedBy}
                              aria-invalid={invalid}
                              value={customer.password}
                              onChangeText={(password) => setCustomer({ ...customer, password })}
                              disabled={mutation.isPending}
                              autoComplete="new-password"
                              showPasswordLabel={t('Hiện mật khẩu')}
                              hidePasswordLabel={t('Ẩn mật khẩu')}
                            />
                          )}
                        </Field>
                      </FormGrid>
                    </>
                  )}
                  <InfoStrip>{t('Tiếp theo: kiểm tra thông tin và hoàn tất tạo khách sạn.')}</InfoStrip>
                </>
              )}
              {step === 3 && (
                <>
                  <DescriptionGrid
                    items={[
                      [t('Tên khách sạn'), hotel.name],
                      [t('Mã khách sạn'), hotel.code],
                      [t('Mô hình'), t(accommodationModelLabel(hotel.type))],
                      [t('Địa chỉ'), hotel.address || '—'],
                      [
                        t('Chủ khách sạn'),
                        existing ? (owners.find((o) => o.value === ownerId)?.label ?? '—') : customer.name,
                      ],
                      [t('Email chủ khách sạn'), existing ? t('Giữ nguyên tài khoản hiện có') : customer.email],
                    ]}
                  />
                  <InfoStrip>{t('Khách sạn được gán cho đối tác đang đăng nhập.')}</InfoStrip>
                </>
              )}
            </YStack>
            {mutation.isError && (
              <ToastNotice tone="error" eventKey={mutation.error}>
                {message(requestError(mutation.error))}
              </ToastNotice>
            )}
            <XStack
              borderTopWidth={1}
              borderColor="$borderColor"
              paddingTop={20}
              justifyContent="space-between"
              gap={16}
              flexWrap="wrap"
            >
              <Button
                intent="outline"
                disabled={mutation.isPending}
                onPress={() => (step === 1 ? onClose() : setStep(step - 1))}
              >
                {step === 1 ? t('Hủy') : t('Quay lại')}
              </Button>
              <Form.Submit component={Button} busyLabel={t('Đang tạo…')}>
                {step === 3 ? t('Tạo khách sạn') : t('Tiếp tục →')}
              </Form.Submit>
            </XStack>
          </ConsoleSurface>
        </WizardLayout>
      </YStack>
    </Form>
  );
}
