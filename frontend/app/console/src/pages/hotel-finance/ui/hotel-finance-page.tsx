import { useEffect, useState } from 'react';
import { YStack, Tabs, Text } from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import { isNativePmsMode, type Accommodation } from '@repo/entities/property';
import { CashBookPanel } from '@/widgets/cash-book-panel';
import { CashShiftDetail } from '@/widgets/cash-shift-detail';
import { CashShiftTable } from '@/widgets/cash-shift-table';
import { DebtPanel } from '@/widgets/debt-panel';
import { useActorNames } from '@/widgets/actor-names';
import { canWrite } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';

type Tab = 'cash-book' | 'cash-shifts' | 'debts';

/** Thu chi: cash book, cash shift history and receivables/payables of one hotel. */
export function HotelFinancePage({
  accommodation,
  can,
  initialTab,
  debtId,
  cashShiftId,
  onCloseCashShift,
  onOpenCashShift,
  unsettledOnly = false,
  onClearAttention,
  ...deps
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodation: Accommodation;
  can: (code: string) => boolean;
  initialTab?: Tab;
  /** A link opened the debts tab on this debt. */
  debtId?: string;
  /** A link opened the cash shifts tab on this shift's detail; closing it asks the app to leave the shift's route. */
  cashShiftId?: string;
  onCloseCashShift?: () => void;
  /** A row of the cash shift history asks to open that shift's detail. */
  onOpenCashShift?: (id: string) => void;
  unsettledOnly?: boolean;
  onClearAttention?: () => void;
}) {
  const { t } = useConsoleText();
  const native = isNativePmsMode(accommodation);
  const staffNames = useActorNames({ ...deps, accommodation, canReadStaff: can('staff.account.read') });
  const tabs = [
    ...(can('finance.cash_entry.read') ? [{ value: 'cash-book' as const, label: t('Sổ quỹ') }] : []),
    ...(can('finance.cash_shift.read') ? [{ value: 'cash-shifts' as const, label: t('Ca thu ngân') }] : []),
    ...(can('finance.debt.read') ? [{ value: 'debts' as const, label: t('Công nợ') }] : []),
  ];
  const [chosen, setChosen] = useState<Tab | undefined>(initialTab);
  useEffect(() => setChosen(initialTab), [initialTab]);
  const tab = unsettledOnly ? 'debts' : (tabs.find((item) => item.value === chosen)?.value ?? tabs[0]?.value);
  const panel = { ...deps, accommodationId: accommodation.id };
  const write = (code: string) => canWrite(native, can, code);
  if (unsettledOnly && !can('finance.debt.read'))
    return <Text role="status">{t('Bạn không có quyền xem công nợ.')}</Text>;
  return (
    <YStack gap={16} minWidth={0}>
      {tabs.length > 1 && (
        <Tabs
          items={tabs}
          value={tab ?? ''}
          onChange={(value) => {
            setChosen(value as Tab);
            if (unsettledOnly && value !== 'debts') onClearAttention?.();
          }}
        />
      )}
      {tab === 'cash-book' && (
        <CashBookPanel
          {...panel}
          staffNames={staffNames}
          canCreate={write('finance.cash_entry.create')}
          canVoid={write('finance.cash_entry.void')}
        />
      )}
      {tab === 'cash-shifts' && (
        <CashShiftTable
          {...panel}
          timeZone={accommodation.timeZone}
          staffNames={staffNames}
          onOpenShift={onOpenCashShift}
        />
      )}
      {tab === 'cash-shifts' && cashShiftId && onCloseCashShift && (
        <CashShiftDetail
          {...panel}
          key={cashShiftId}
          shiftId={cashShiftId}
          timeZone={accommodation.timeZone}
          staffNames={staffNames}
          onClose={onCloseCashShift}
        />
      )}
      {tab === 'debts' && (
        <DebtPanel
          {...panel}
          unsettledOnly={unsettledOnly}
          onPresetChange={onClearAttention}
          canCreate={write('finance.debt.create')}
          canUpdate={write('finance.debt.update')}
          canVoid={write('finance.debt.update')}
          canSettle={write('finance.debt.settle')}
          canReadSuppliers={can('inventory.supplier.read')}
          focusDebtId={debtId}
        />
      )}
    </YStack>
  );
}
