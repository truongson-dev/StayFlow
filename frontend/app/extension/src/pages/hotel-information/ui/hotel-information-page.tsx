import { translateMessage, translateUi, useUiLanguage, accommodationTypeLabel } from '@/shared/lib';
import { useNavigationState, type NavigationReporter } from '@/shared/lib';
import { useState, type ComponentRef } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  Button,
  FieldGroup,
  Form,
  Input,
  Label,
  Text,
  XStack,
  YStack,
  SvgAsset,
  hotelBannerAsset,
  Building,
  Hash,
  MapPin,
  Phone,
  Mail,
  Bed,
  Layers,
  useForm,
  useFieldControls,
} from '@di/ui';
import { accommodationQueryOptions, type AccommodationInput } from '@repo/entities/property';
import {
  accommodationDetailsFieldErrors,
  accommodationDetailsFieldOrder,
  updateAccommodationMutationOptions,
  type UpdateAccommodationDependencies,
} from '@repo/features/update-accommodation';
import { translateFieldErrors } from '@repo/shared/lib';
import { useHotelMetrics } from '../model/use-hotel-metrics';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';

export function HotelInformationPage({
  dependencies: d,
  canUpdate,
  canReadRooms,
  canReadFloors,
  onNavigationState,
}: {
  dependencies: UpdateAccommodationDependencies;
  canUpdate: boolean;
  canReadRooms: boolean;
  canReadFloors: boolean;
  onNavigationState?: NavigationReporter;
}) {
  useUiLanguage();
  const hotel = useQuery(accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId));
  const update = useMutation(updateAccommodationMutationOptions(d));
  const [draft, setDraft] = useState<AccommodationInput | null>(null);
  const control = useFieldControls<ComponentRef<typeof Input>>();
  const form = useForm({
    errors: draft ? translateFieldErrors(accommodationDetailsFieldErrors(draft), translateMessage) : {},
    order: accommodationDetailsFieldOrder,
    busy: update.isPending,
  });
  const { reset } = form;
  function edit(next: AccommodationInput | null) {
    reset();
    setDraft(next);
  }
  const dirty = Boolean(
    draft &&
    hotel.data &&
    Object.entries(draft).some(
      ([key, value]) => (value ?? '') !== (hotel.data![key as keyof AccommodationInput] ?? ''),
    ),
  );
  useNavigationState(dirty, update.isPending, onNavigationState);
  const metrics = useHotelMetrics(d, canReadRooms, canReadFloors);
  const icons = {
    name: <Building size={20} color="$primary" />,
    code: <Hash size={20} color="$primary" />,
    type: <Building size={20} color="$primary" />,
    address: <MapPin size={20} color="$primary" />,
    hotline: <Phone size={20} color="$primary" />,
    email: <Mail size={20} color="$primary" />,
  };
  const fields = [
    ['name', translateUi('Tên khách sạn')],
    ['code', translateUi('Mã khách sạn')],
    ['type', translateUi('Loại hình')],
    ['address', translateUi('Địa chỉ')],
    ['hotline', translateUi('Điện thoại')],
    ['email', 'Email'],
  ] as const;
  return (
    <YStack gap={8} flexGrow={1}>
      <QueryFeedback
        pending={hotel.isPending}
        error={hotel.error}
        failed={translateUi('Chưa tải được thông tin khách sạn.')}
        loaded={!!hotel.data}
        onRetry={() => void hotel.refetch()}
      />
      {hotel.data && (
        <>
          <SvgAsset asset={hotelBannerAsset} width="100%" height={130} />
          {draft ? (
            <Form form={form} onSubmit={() => update.mutate(draft, { onSuccess: () => edit(null) })}>
              <YStack gap="$md">
                {fields.map(([key, label]) => (
                  <FieldGroup key={key} control={control(key)} name={key} label={translateUi(label)} gap="$xs">
                    <YStack gap="$xs">
                      <Label htmlFor={`hotel-${key}`}>{translateUi(label)}</Label>
                      <Input
                        ref={control(key)}
                        id={`hotel-${key}`}
                        value={draft[key] ?? ''}
                        aria-invalid={!!form.error(key as never)}
                        disabled={update.isPending}
                        onChangeText={(value) =>
                          setDraft((previous) => (previous ? { ...previous, [key]: value } : null))
                        }
                      />
                    </YStack>
                  </FieldGroup>
                ))}
                <OperationError error={update.error} />
                <Form.Submit>{translateUi('Lưu thông tin')}</Form.Submit>
                <Button intent="ghost" disabled={update.isPending} onPress={() => edit(null)}>
                  {translateUi('Hủy chỉnh sửa')}
                </Button>
              </YStack>
            </Form>
          ) : (
            <>
              <YStack gap={0}>
                {fields.map(([key, label]) =>
                  hotel.data![key] ? (
                    <XStack key={key} gap={8} paddingHorizontal={8} minHeight={34} alignItems="center">
                      {icons[key]}
                      <Text width={84} variant="body" color="$operationsTextMutedThemed">
                        {translateUi(label)}
                      </Text>
                      {key === 'email' || key === 'hotline' ? (
                        <a
                          href={`${key === 'email' ? 'mailto' : 'tel'}:${hotel.data![key]}`}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            overflowWrap: 'anywhere',
                            fontSize: 14,
                            lineHeight: '20px',
                            color: 'inherit',
                          }}
                        >
                          {hotel.data![key]}
                        </a>
                      ) : (
                        <Text flex={1} minWidth={0} variant="body">
                          {key === 'type' ? accommodationTypeLabel(hotel.data!.type) : hotel.data![key]}
                        </Text>
                      )}
                    </XStack>
                  ) : null,
                )}
              </YStack>
              {(canReadRooms || canReadFloors) && (
                <YStack gap={8}>
                  <Text fontSize={16} lineHeight={24} fontWeight="700">
                    {translateUi('Quy mô & vận hành')}
                  </Text>
                  <XStack gap={8}>
                    {metrics.map(
                      (metric, index) =>
                        (index === 0 ? canReadRooms : canReadFloors) && (
                          <YStack key={index} width={70} minHeight={72} gap={2} alignItems="center">
                            {index === 0 ? <Bed size={24} color="$primary" /> : <Layers size={24} color="$primary" />}
                            {metric.data !== undefined && (
                              <Text fontSize={20} lineHeight={24} fontWeight="700">
                                {metric.data}
                              </Text>
                            )}
                            <Text variant="caption" color="$operationsTextMutedThemed">
                              {index === 0 ? translateUi('phòng') : translateUi('tầng')}
                            </Text>
                          </YStack>
                        ),
                    )}
                  </XStack>
                  <QueryFeedback
                    pending={metrics.some((metric) => metric.isLoading)}
                    error={metrics.find((metric) => metric.error)?.error}
                    loaded={metrics.every((metric) => !metric.isError || !!metric.data)}
                    onRetry={() => {
                      if (canReadRooms) void metrics[0]!.refetch();
                      if (canReadFloors) void metrics[1]!.refetch();
                    }}
                  />
                </YStack>
              )}
              {canUpdate && (
                <Button
                  intent="outline"
                  onPress={() => {
                    const data = hotel.data!;
                    edit({
                      name: data.name,
                      code: data.code,
                      type: data.type,
                      address: data.address,
                      hotline: data.hotline,
                      email: data.email,
                    });
                  }}
                >
                  {translateUi('Chỉnh sửa')}
                </Button>
              )}
            </>
          )}
        </>
      )}
    </YStack>
  );
}
