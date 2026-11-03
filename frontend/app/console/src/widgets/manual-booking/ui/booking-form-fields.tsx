import { useId, useRef, type ComponentRef, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import {
  Button,
  Checkbox,
  DateField,
  Field,
  FieldGroup,
  FieldLabel,
  FormGrid,
  FormScope,
  FormSection,
  Input,
  LoadFailedState,
  Plus,
  Text,
  TimeInput,
  ToastNotice,
  Trash2,
  XStack,
  YStack,
  useForm,
  type FormModel,
} from '@di/ui';
import { ChoiceField, SelectField } from '@di/ui/desktop.web';
import { bookingSourceLabels, bookingSources, type BookingSource, type RatePlan } from '@repo/entities/booking';
import type { RoomType } from '@repo/entities/property';
import { applyVoucherFieldErrors, type CreateBookingField } from '@repo/features/create-booking';
import { daysBetween, formatMoney, translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { ratePlanLabel, requestError } from '@/shared/lib';
import { draftStay, type BookingDraft } from '../model/booking-draft';
import type { BookingQuote } from '../model/use-booking-quote';

/** Width of a time box beside its date: `HH:mm` with the clock icon, so the date keeps the rest of the row. */
const TIME_FIELD_WIDTH = 132;
/** Width of a room line's rate plan select, so the room type takes the rest of the line. */
const RATE_PLAN_FIELD_WIDTH = 132;
const RATE_PLANS = ['HOUR', 'DAY', 'OVERNIGHT'] as const;

/**
 * What the form lets staff change. `all` is a booking not yet in house (the new-booking drawer and the edit of a HOLD or
 * CONFIRMED booking); a stay already in house only extends its check-out (`check-out`) or, when its stays are managed
 * elsewhere, edits only its note (`note`).
 */
export type BookingFormScope = 'all' | 'check-out' | 'note';

/**
 * The one body of the Console's booking drawers, the new-booking form's: who books, who stays, when, through which
 * channel, which rooms, the price and the note. Both drawers draw their title and footer around it; the new-booking
 * drawer adds its deposit section after "Thông tin giá".
 */
export function BookingFormFields({
  draft,
  form,
  price,
  types,
  timeZone,
  busy,
  scope = 'all',
  canChangeRoomCount = true,
  roomAssignment = false,
  contactNote,
  stayNote,
  stays,
  deposit,
}: {
  draft: BookingDraft;
  form: FormModel<CreateBookingField>;
  price: BookingQuote;
  types: Pick<UseQueryResult<RoomType[]>, 'data' | 'isError' | 'error' | 'refetch'>;
  timeZone: string;
  busy: boolean;
  scope?: BookingFormScope;
  /** "Thêm phòng" and the delete of a room line. */
  canChangeRoomCount?: boolean;
  /** A saved booking: each line says which room it holds, or that the room is assigned again from its type. */
  roomAssignment?: boolean;
  /** Said under the booker of a saved booking. */
  contactNote?: string;
  /** Said under the stay section's title instead of the night count. */
  stayNote?: string;
  /** The stays of an in-house booking, managed in their own screen. */
  stays?: ReactNode;
  /** Drawn after "Thông tin giá". */
  deposit?: ReactNode;
}) {
  const { t, message, intl } = useConsoleText();
  const money = (amount: number) => formatMoney(amount, intl);
  const roomFieldId = useId();
  const voucherInput = useRef<ComponentRef<typeof Input>>(null);
  const voucherApply = useForm({
    errors: translateFieldErrors(applyVoucherFieldErrors(draft.voucherDraft), message),
    order: ['code'],
    busy,
  });
  const { outOfOrder } = draftStay(draft, timeZone);
  const nights = daysBetween(draft.start, draft.end);
  const { quote } = price;
  const typeOptions = (types.data ?? []).filter(
    (type) => type.isActive || draft.rooms.some((line) => line.roomTypeId === type.id),
  );
  return (
    <>
      {scope === 'all' && (
        <>
          <FormSection title={t('Người đặt')}>
            {draft.guestId ? (
              <XStack
                alignItems="center"
                gap={12}
                padding={12}
                paddingLeft={16}
                borderWidth={1}
                borderColor="$desktopBorder"
                borderRadius={10}
              >
                <YStack flex={1} minWidth={0} gap={2}>
                  <Text fontSize={12} lineHeight={16} color="$muted">
                    {t('Khách đã có')}
                  </Text>
                  <Text fontWeight="600">{draft.name || t('Khách đã lưu')}</Text>
                  <Text muted={!draft.phone}>{draft.phone || t('Chưa có số điện thoại')}</Text>
                </YStack>
                <Button
                  disabled={busy}
                  intent="ghost"
                  onPress={() => draft.set({ guestId: '', name: '', phone: '', email: '' })}
                >
                  {t('Nhập khách mới')}
                </Button>
              </XStack>
            ) : (
              <>
                <Field label={t('Họ tên người đặt')} name="name" required>
                  {({ id, describedBy, invalid }) => (
                    <Input
                      id={id}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      value={draft.name}
                      onChangeText={(name) => draft.set({ name })}
                      maxLength={120}
                      disabled={busy}
                    />
                  )}
                </Field>
                <FormGrid columns={1} gap={16}>
                  <Field label={t('Số điện thoại')} name="phone">
                    {({ id, describedBy, invalid }) => (
                      <Input
                        id={id}
                        aria-describedby={describedBy}
                        aria-invalid={invalid}
                        value={draft.phone}
                        onChangeText={(phone) => draft.set({ phone })}
                        inputMode="tel"
                        maxLength={20}
                        disabled={busy}
                      />
                    )}
                  </Field>
                  <Field label={t('Email')} name="email">
                    {({ id, describedBy, invalid }) => (
                      <Input
                        id={id}
                        aria-describedby={describedBy}
                        aria-invalid={invalid}
                        value={draft.email}
                        onChangeText={(email) => draft.set({ email })}
                        inputMode="email"
                        maxLength={254}
                        disabled={busy}
                      />
                    )}
                  </Field>
                </FormGrid>
              </>
            )}
            {contactNote && <Text muted>{contactNote}</Text>}
            <XStack gap={12} alignItems="center">
              <Checkbox
                aria-label={t('Đặt hộ người khác')}
                checked={draft.bookingForOther}
                disabled={busy}
                onCheckedChange={(checked) => draft.set({ bookingForOther: checked === true })}
              />
              <Text>{t('Đặt hộ người khác')}</Text>
            </XStack>
          </FormSection>
          {draft.bookingForOther && (
            <FormSection title={t('Người lưu trú')}>
              <Field label={t('Họ tên')} name="stayingName" required>
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    value={draft.stayingName}
                    onChangeText={(stayingName) => draft.set({ stayingName })}
                    maxLength={120}
                    disabled={busy}
                  />
                )}
              </Field>
              <Field label={t('Số điện thoại')} name="stayingPhone">
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    value={draft.stayingPhone}
                    onChangeText={(stayingPhone) => draft.set({ stayingPhone })}
                    inputMode="tel"
                    maxLength={20}
                    disabled={busy}
                  />
                )}
              </Field>
            </FormSection>
          )}
        </>
      )}
      {scope === 'note' ? (
        stays
      ) : (
        <FormSection
          title={t('Thời gian lưu trú')}
          description={stayNote ?? (nights > 0 ? t('{0} đêm', nights) : nights === 0 ? t('Trong ngày') : undefined)}
        >
          <FieldGroup name="stay" label={t('Thời gian lưu trú')}>
            <YStack gap={16}>
              {scope === 'all' && (
                <XStack gap={12} alignItems="flex-start">
                  <YStack flex={1} minWidth={0}>
                    <DateField
                      label={t('Ngày nhận phòng')}
                      name="checkIn"
                      required
                      value={draft.start}
                      disabled={busy}
                      onValueChange={(start) => draft.set({ start })}
                    />
                  </YStack>
                  <YStack width={TIME_FIELD_WIDTH} flexShrink={0}>
                    <Field label={t('Giờ nhận phòng')} required>
                      {({ id }) => (
                        <TimeInput id={id} value={draft.startTime} disabled={busy} onValueChange={draft.setStartTime} />
                      )}
                    </Field>
                  </YStack>
                </XStack>
              )}
              <XStack gap={12} alignItems="flex-start">
                <YStack flex={1} minWidth={0}>
                  <DateField
                    label={t('Ngày trả phòng')}
                    name="checkOutDate"
                    required
                    value={draft.end}
                    min={draft.start}
                    disabled={busy}
                    onValueChange={(end) => draft.set({ end })}
                  />
                </YStack>
                <YStack width={TIME_FIELD_WIDTH} flexShrink={0}>
                  <Field
                    label={t('Giờ trả phòng')}
                    name="checkOut"
                    required
                    error={outOfOrder ? t('Giờ trả phòng phải sau giờ nhận phòng.') : undefined}
                  >
                    {({ id, invalid }) => (
                      <TimeInput
                        id={id}
                        value={draft.endTime}
                        invalid={invalid}
                        disabled={busy}
                        onValueChange={draft.setEndTime}
                      />
                    )}
                  </Field>
                </YStack>
              </XStack>
            </YStack>
          </FieldGroup>
          {scope === 'all' && (
            <ChoiceField
              label={t('Nguồn đặt')}
              name="source"
              required
              value={draft.source}
              disabled={busy}
              options={bookingSources.map((value) => ({ value, label: message(bookingSourceLabels[value]) }))}
              onValueChange={(value) => draft.set({ source: value as BookingSource })}
            />
          )}
        </FormSection>
      )}
      {scope === 'all' && (
        <>
          <FormSection
            title={t('Phòng')}
            action={
              canChangeRoomCount && (
                <Button intent="outline" disabled={busy} onPress={draft.addRoom}>
                  <Plus size={16} color="$actionTextThemed" />
                  {t('Thêm phòng')}
                </Button>
              )
            }
          >
            {types.isError && (
              <>
                <ToastNotice
                  action={{ label: t('Thử lại'), onPress: () => void types.refetch() }}
                  eventKey={types.error}
                >
                  {message(requestError(types.error))}
                </ToastNotice>
                <LoadFailedState message={t('Chưa tải được hạng phòng.')} onRetry={() => void types.refetch()} />
              </>
            )}
            <FieldGroup name="rooms" label={t('Hạng phòng')}>
              <YStack gap={8}>
                <XStack gap={8} alignItems="center">
                  <YStack flex={1} minWidth={0}>
                    <FieldLabel htmlFor={`${roomFieldId}-${draft.rooms[0]?.key}-type`} required>
                      {t('Hạng phòng')}
                    </FieldLabel>
                  </YStack>
                  <YStack width={RATE_PLAN_FIELD_WIDTH} flexShrink={0}>
                    <FieldLabel htmlFor={`${roomFieldId}-${draft.rooms[0]?.key}-plan`} required>
                      {t('Gói giá')}
                    </FieldLabel>
                  </YStack>
                  {canChangeRoomCount && <YStack width="$button" flexShrink={0} />}
                </XStack>
                {draft.rooms.map((line) => (
                  <YStack key={line.key} gap={4}>
                    <XStack gap={8} alignItems="center">
                      <YStack flex={1} minWidth={0}>
                        <SelectField
                          id={`${roomFieldId}-${line.key}-type`}
                          appearance="popover"
                          accessibilityLabel={t('Hạng phòng')}
                          value={line.roomTypeId}
                          disabled={busy}
                          options={[
                            { value: '', label: t('Chọn hạng phòng') },
                            ...typeOptions.map((type) => ({ value: type.id, label: type.name })),
                          ]}
                          onValueChange={(roomTypeId) => draft.setRoomType(line.key, roomTypeId)}
                        />
                      </YStack>
                      <YStack width={RATE_PLAN_FIELD_WIDTH} flexShrink={0}>
                        <SelectField
                          id={`${roomFieldId}-${line.key}-plan`}
                          appearance="popover"
                          accessibilityLabel={t('Gói giá')}
                          value={line.ratePlan}
                          disabled={busy}
                          options={RATE_PLANS.map((value) => ({ value, label: ratePlanLabel(value, t) }))}
                          onValueChange={(value) => draft.editRoom(line.key, { ratePlan: value as RatePlan })}
                        />
                      </YStack>
                      {canChangeRoomCount && (
                        <Button
                          intent="ghost"
                          iconOnly
                          aria-label={t('Xóa phòng')}
                          disabled={busy || draft.rooms.length === 1}
                          onPress={() => draft.removeRoom(line.key)}
                        >
                          <Trash2 size={16} color="$actionTextThemed" />
                        </Button>
                      )}
                    </XStack>
                    {roomAssignment && (
                      <Text muted fontSize={12}>
                        {line.roomId
                          ? t('Phòng {0}', line.roomCode ?? '')
                          : t('Phòng cụ thể sẽ được xếp lại theo hạng phòng đã chọn.')}
                      </Text>
                    )}
                  </YStack>
                ))}
              </YStack>
            </FieldGroup>
          </FormSection>
          <FormSection title={t('Thông tin giá')}>
            <Field label={t('Mã voucher')} name="voucher">
              {({ id, describedBy, invalid }) => (
                <XStack gap={12} alignItems="center">
                  <FormScope form={voucherApply}>
                    <FieldGroup name="code" label={t('Mã voucher')} control={voucherInput} flex={1} minWidth={0}>
                      <Input
                        ref={voucherInput}
                        id={id}
                        aria-describedby={describedBy}
                        aria-invalid={invalid}
                        value={draft.voucher}
                        onChangeText={(voucher) => draft.set({ voucher })}
                        disabled={busy}
                        maxLength={40}
                        flex={1}
                        minWidth={0}
                      />
                    </FieldGroup>
                  </FormScope>
                  {/* Applying checks the code against the quote: locked only while this same code is being quoted. */}
                  <Button
                    intent="outline"
                    disabled={busy || (quote.isFetching && !draft.voucherUnapplied)}
                    onPress={() =>
                      // A code is checked against the quote of the chosen rooms and stay: both must be there.
                      voucherApply.submit(() =>
                        form.submit(
                          () => {
                            voucherApply.reset();
                            if (draft.voucherDraft === draft.appliedVoucher) void quote.refetch();
                            else draft.set({ appliedVoucher: draft.voucherDraft });
                          },
                          { only: ['checkIn', 'checkOut', 'rooms'] },
                        ),
                      )
                    }
                  >
                    {t('Áp dụng')}
                  </Button>
                  {(draft.voucher || draft.appliedVoucher) && (
                    <Button
                      intent="ghost"
                      disabled={busy}
                      onPress={() => {
                        draft.set({ voucher: '', appliedVoucher: '' });
                        voucherApply.reset();
                      }}
                    >
                      {t('Bỏ mã')}
                    </Button>
                  )}
                </XStack>
              )}
            </Field>
            {draft.voucherUnapplied && !form.error('voucher') && (
              <Text muted>{t('Bấm Áp dụng để kiểm tra mã hoặc Bỏ mã để tiếp tục không dùng voucher.')}</Text>
            )}
            {price.active &&
              (!price.canQuote || price.problem ? (
                <Text muted>{t('Chọn phòng và thời gian lưu trú để xem giá.')}</Text>
              ) : quote.isFetching ? (
                <Text muted>{t('Đang tính giá…')}</Text>
              ) : quote.isError ? (
                <YStack gap={8}>
                  <Text role="alert">{message(requestError(quote.error))}</Text>
                  <Button intent="outline" disabled={busy} onPress={() => void quote.refetch()}>
                    {t('Thử lại')}
                  </Button>
                </YStack>
              ) : (
                quote.isSuccess && (
                  <YStack
                    gap={12}
                    padding={16}
                    borderWidth={1}
                    borderColor="$desktopBorder"
                    borderRadius={10}
                    aria-live="polite"
                  >
                    <XStack justifyContent="space-between" gap={12}>
                      <Text>{t('Tiền phòng')}</Text>
                      <Text>{money(quote.data.subtotal)}</Text>
                    </XStack>
                    {quote.data.voucherCode && (
                      <XStack justifyContent="space-between" gap={12}>
                        <Text>{t('Voucher {0}', quote.data.voucherCode)}</Text>
                        <Text>−{money(quote.data.discount)}</Text>
                      </XStack>
                    )}
                    {quote.data.vat !== 0 && (
                      <XStack justifyContent="space-between" gap={12}>
                        <Text>{t('VAT {0}%', quote.data.vatPercent)}</Text>
                        <Text>{money(quote.data.vat)}</Text>
                      </XStack>
                    )}
                    <XStack justifyContent="space-between" gap={12}>
                      <Text fontWeight="700">{t('Tổng thanh toán')}</Text>
                      <Text fontWeight="700">{money(quote.data.totalWithVat)}</Text>
                    </XStack>
                  </YStack>
                )
              ))}
          </FormSection>
          {deposit}
        </>
      )}
      <Field label={t('Ghi chú')} name="note">
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            value={draft.note}
            onChangeText={(note) => draft.set({ note })}
            maxLength={500}
            disabled={busy}
          />
        )}
      </Field>
    </>
  );
}
