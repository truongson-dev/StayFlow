import { useState } from 'react';
import { YStack, Tabs } from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import { isNativePmsMode, type Accommodation } from '@repo/entities/property';
import { EinvoicePanel } from '@/widgets/einvoice-panel';
import { EinvoiceProviderPanel } from '@/widgets/einvoice-provider-panel';
import { useActorNames } from '@/widgets/actor-names';
import { canWrite } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';

type Tab = 'invoices' | 'provider';

/** Hóa đơn điện tử: the invoice list and, for `einvoice.provider.manage`, the MISA connection. */
export function HotelEinvoicesPage({
  accommodation,
  can,
  onOpenBooking,
  ...deps
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodation: Accommodation;
  can: (code: string) => boolean;
  onOpenBooking?: (id: string) => void;
}) {
  const { t } = useConsoleText();
  const native = isNativePmsMode(accommodation);
  const staffNames = useActorNames({ ...deps, accommodation, canReadStaff: can('staff.account.read') });
  const tabs = [
    ...(can('einvoice.invoice.read') ? [{ value: 'invoices' as const, label: t('Hóa đơn') }] : []),
    ...(can('einvoice.provider.manage') ? [{ value: 'provider' as const, label: t('Kết nối MISA') }] : []),
  ];
  const [chosen, setChosen] = useState<Tab>();
  const tab = tabs.find((item) => item.value === chosen)?.value ?? tabs[0]?.value;
  const panel = { ...deps, accommodationId: accommodation.id };
  const write = (code: string) => canWrite(native, can, code);
  return (
    <YStack gap={16} minWidth={0}>
      {tabs.length > 1 && <Tabs items={tabs} value={tab ?? ''} onChange={(value) => setChosen(value as Tab)} />}
      {tab === 'invoices' && (
        <EinvoicePanel
          {...panel}
          staffNames={staffNames}
          timeZone={accommodation.timeZone}
          canCreate={write('einvoice.invoice.create')}
          canUpdate={write('einvoice.invoice.update')}
          canIssue={write('einvoice.invoice.issue')}
          canCancel={write('einvoice.invoice.cancel')}
          onOpenBooking={can('booking.booking.read') ? onOpenBooking : undefined}
        />
      )}
      {tab === 'provider' && (
        <EinvoiceProviderPanel
          {...panel}
          canSave={write('einvoice.provider.manage')}
          canReadPolicy={can('configuration.business_policy.read')}
          policyRights={{
            create: can('configuration.business_policy.create'),
            update: can('configuration.business_policy.update'),
          }}
        />
      )}
    </YStack>
  );
}
