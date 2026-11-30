import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoadFailedState, ToastNotice, StatusPill, Button, ClipboardPen, Text } from '@di/ui';
import { apiErrorCode, type HttpClient } from '@repo/shared/api';
import {
  EXTERNAL_PMS_PROFILE_ID,
  NATIVE_PMS_PROFILE_ID,
  pmsModeOf,
  type Accommodation,
  type PmsProfileId,
} from '@repo/entities/property';
import { pmsHoldCount, type PmsHolds, type PmsHoldTarget } from '@repo/entities/pms';
import { createSelectPmsProfile } from '@repo/features/select-pms-profile';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import {
  ConfirmationDialog,
  HotelSettingsSection,
  HotelSettingsReadGroup,
  HotelSettingsField,
  HotelSettingsSelect,
  HotelSettingsFormGroup,
  HotelSettingsActions,
  useHotelSettingsEditGuard,
} from '@/shared/ui';
import { PmsHoldsDialog } from './pms-holds-dialog';

const modeLabels = {
  native: 'StayFlow PMS (nội bộ)',
  external: 'PMS bên ngoài',
} as const;

/**
 * Owner-only switch between StayFlow native PMS and an external PMS, with an explicit confirmation.
 * The backend also refuses anyone but the Owner or its Agency; the app mounts this only for the Owner.
 * Leaving native mode first reads what StayFlow still holds: with anything left, the Owner sees each item and where to
 * settle it (`onOpenHold`) instead of a confirmation that could only be refused.
 */
export function PmsModeSwitch({
  client,
  sessionScope,
  getScope,
  accommodation,
  canOpenHold,
  onOpenHold,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodation: Accommodation;
  canOpenHold: (target: PmsHoldTarget) => boolean;
  onOpenHold: (target: PmsHoldTarget) => void;
}) {
  const { t, message } = useConsoleText();
  const requestEdit = useHotelSettingsEditGuard();
  const queryClient = useQueryClient();
  const current: PmsProfileId = pmsModeOf(accommodation) === 'native' ? NATIVE_PMS_PROFILE_ID : EXTERNAL_PMS_PROFILE_ID;
  const [choice, setChoice] = useState(current);
  const [editing, setEditing] = useState(false);
  const [verifying, setVerifying] = useState<'closed' | 'confirm' | 'blocked'>('closed');
  const [holds, setHolds] = useState<PmsHolds | null>(null);
  const feature = useMemo(
    () => createSelectPmsProfile({ client, queryClient, sessionScope, accommodationId: accommodation.id, getScope }),
    [client, queryClient, sessionScope, accommodation.id, getScope],
  );
  useEffect(() => () => feature.reset(), [feature]);
  const select = useMutation(feature.mutations.select);
  const readHolds = useMutation(feature.mutations.readHolds);
  const busy = select.isPending || readHolds.isPending;
  // Every accommodation runs one PMS (StayFlow by default), so there is no "no PMS" choice to offer.
  const options: { value: PmsProfileId; label: string }[] = [
    { value: NATIVE_PMS_PROFILE_ID, label: t(modeLabels.native) },
    { value: EXTERNAL_PMS_PROFILE_ID, label: t(modeLabels.external) },
  ];
  function close() {
    if (busy) return;
    feature.reset();
    select.reset();
    readHolds.reset();
    setVerifying('closed');
  }
  /** What StayFlow still holds decides the next step; a failed read stops here and never lets the switch through. */
  function showHolds(found: PmsHolds) {
    setHolds(found);
    setVerifying('blocked');
  }
  function save() {
    select.reset();
    readHolds.reset();
    // Only leaving native mode can be blocked: StayFlow stops keeping the money, so nothing may be left in it.
    if (pmsModeOf(accommodation) !== 'native' || choice === NATIVE_PMS_PROFILE_ID) {
      setVerifying('confirm');
      return;
    }
    readHolds.mutate(undefined, {
      onSuccess: (found) => (pmsHoldCount(found) > 0 ? showHolds(found) : setVerifying('confirm')),
    });
  }
  function confirm() {
    select.mutate(choice, {
      onSuccess: () => {
        setVerifying('closed');
        setEditing(false);
      },
      // Something changed since the read (a booking, a payment): show the Owner exactly what blocks now.
      onError: (error) => {
        if (apiErrorCode(error) !== 'PROPERTY_PMS_NATIVE_MONEY_OPEN') return;
        readHolds.mutate(undefined, {
          onSuccess: (found) => {
            if (pmsHoldCount(found) === 0) return;
            select.reset();
            showHolds(found);
          },
          onError: () => setVerifying('closed'),
        });
      },
    });
  }
  const failure = select.error;
  return (
    <HotelSettingsSection
      editing={editing}
      dirty={choice !== current}
      busy={busy || verifying !== 'closed'}
      onCloseEdit={() => {
        setChoice(current);
        select.reset();
        setEditing(false);
      }}
      id="pms"
      group="general"
      description={t(
        'StayFlow PMS quản lý đặt phòng, thu chi, kho và hóa đơn ngay trong StayFlow. PMS bên ngoài chỉ đồng bộ phòng và lưu trú về StayFlow.',
      )}
      title={t('Chế độ PMS')}
      actions={
        !editing ? (
          <Button
            intent="ghost"
            compactAction
            onPress={() => {
              if (!requestEdit('pms')) return;
              setChoice(current);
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
        editing && choice !== current ? (
          <StatusPill tone="warning" compact>
            {t('Có thay đổi chưa lưu.')}
          </StatusPill>
        ) : undefined
      }
      footer={
        editing ? (
          <HotelSettingsActions
            cancelLabel={t('Hủy')}
            saveLabel={t('Đổi chế độ PMS')}
            saveDisabled={choice === current}
            busy={busy || verifying !== 'closed'}
            onCancel={() => {
              setChoice(current);
              select.reset();
              setEditing(false);
            }}
            onSave={save}
          />
        ) : undefined
      }
    >
      {editing ? (
        <HotelSettingsFormGroup>
          <HotelSettingsField label={t('Chế độ PMS')}>
            {({ id, describedBy, invalid }) => (
              <HotelSettingsSelect
                id={id}
                appearance="desktop"
                accessibilityLabel={t('Chế độ PMS')}
                describedBy={describedBy}
                invalid={invalid}
                disabled={busy || verifying !== 'closed'}
                value={choice}
                onValueChange={setChoice}
                options={options}
              />
            )}
          </HotelSettingsField>
        </HotelSettingsFormGroup>
      ) : (
        <HotelSettingsReadGroup rows={[{ label: t('Chế độ PMS'), value: t(modeLabels[pmsModeOf(accommodation)]) }]} />
      )}
      {readHolds.isError && (
        <>
          <ToastNotice tone="error" eventKey={readHolds.error} action={{ label: t('Thử lại'), onPress: save }}>
            {message(requestError(readHolds.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa kiểm tra được việc cần xử lý trước khi đổi chế độ PMS.')} onRetry={save} />
        </>
      )}
      {verifying === 'blocked' && holds && (
        <PmsHoldsDialog
          holds={holds}
          canOpen={canOpenHold}
          onOpen={(target) => {
            setVerifying('closed');
            onOpenHold(target);
          }}
          onDismiss={close}
        />
      )}
      {verifying === 'confirm' && (
        <ConfirmationDialog
          title={t('Đổi chế độ PMS')}
          description={t('Đổi chế độ PMS thay đổi nơi quản lý đặt phòng và tiền của khách sạn.')}
          busy={busy}
          confirmLabel={t('Xác nhận')}
          error={failure ? message(requestError(failure)) : undefined}
          onConfirm={confirm}
          onClose={close}
        />
      )}
    </HotelSettingsSection>
  );
}
