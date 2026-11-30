import { useState } from 'react';
import { YStack, Tabs, Text, Button } from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import { isNativePmsMode, type Accommodation } from '@repo/entities/property';
import { InventoryDocumentPanel } from '@/widgets/inventory-document-panel';
import { InventoryItemPanel } from '@/widgets/inventory-item-panel';
import { ServiceOrderPanel } from '@/widgets/service-order-panel';
import { StockMovementPanel } from '@/widgets/stock-movement-panel';
import { SupplierPanel } from '@/widgets/supplier-panel';
import { canWrite, useHotelToday } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';

type Tab = 'items' | 'suppliers' | 'documents' | 'movements' | 'orders';

/** Kho: catalog and stock, suppliers, stock documents, the stock ledger and service orders of one hotel. */
export function HotelInventoryPage({
  accommodation,
  can,
  offDuty = false,
  lowStockDate,
  onClearAttention,
  onOpenHistoricalStock,
  ...deps
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodation: Accommodation;
  can: (code: string) => boolean;
  offDuty?: boolean;
  lowStockDate?: string;
  onClearAttention?: () => void;
  onOpenHistoricalStock?: () => void;
}) {
  const { t } = useConsoleText();
  const today = useHotelToday(accommodation.timeZone);
  const native = isNativePmsMode(accommodation);
  const tabs = [
    ...(can('inventory.item.read') ? [{ value: 'items' as const, label: t('Hàng hóa') }] : []),
    ...(can('inventory.supplier.read') ? [{ value: 'suppliers' as const, label: t('Nhà cung cấp') }] : []),
    ...(can('inventory.document.read') ? [{ value: 'documents' as const, label: t('Phiếu kho') }] : []),
    ...(can('inventory.document.read') && can('inventory.item.read')
      ? [{ value: 'movements' as const, label: t('Nhật ký kho') }]
      : []),
    ...(can('inventory.service_order.read') ? [{ value: 'orders' as const, label: t('Đơn dịch vụ') }] : []),
  ];
  const [chosen, setChosen] = useState<Tab>();
  const lowStock = lowStockDate !== undefined;
  const tab = lowStock ? 'items' : (tabs.find((item) => item.value === chosen)?.value ?? tabs[0]?.value);
  const panel = { ...deps, accommodationId: accommodation.id };
  const write = (code: string) => canWrite(native, can, code);
  if (lowStock && (!can('inventory.item.read') || lowStockDate !== today))
    return (
      <YStack gap={12}>
        <Text role="status">
          {t(
            !can('inventory.item.read')
              ? 'Bạn không có quyền xem hàng hóa.'
              : lowStockDate && lowStockDate < today && !can('reporting.report.read')
                ? 'Bạn cần quyền xem báo cáo để mở hàng sắp hết của ngày đã chọn.'
                : 'Kho hiển thị tồn hiện tại. Hãy mở báo cáo để xem hàng sắp hết của ngày đã chọn.',
          )}
        </Text>
        {onOpenHistoricalStock && lowStockDate && lowStockDate < today && (
          <Button intent="link" alignSelf="flex-start" onPress={onOpenHistoricalStock}>
            {t('Xem báo cáo hàng sắp hết')}
          </Button>
        )}
        <Button intent="link" alignSelf="flex-start" onPress={onClearAttention}>
          {t('Mở Kho hiện tại')}
        </Button>
      </YStack>
    );
  return (
    <YStack gap={20} minWidth={0}>
      {native && offDuty && (
        <Text muted fontSize={13}>
          {t(
            'Bạn đang ngoài ca. Mở biểu tượng ca làm việc trên thanh điều hướng để bắt đầu ca và thực hiện thao tác kho.',
          )}
        </Text>
      )}
      {tabs.length > 1 && (
        <Tabs
          items={tabs}
          value={tab ?? ''}
          onChange={(value) => {
            setChosen(value as Tab);
            if (lowStock && value !== 'items') onClearAttention?.();
          }}
        />
      )}
      {tab === 'items' && (
        <InventoryItemPanel
          key={lowStock ? 'low-stock' : 'catalog'}
          {...panel}
          attentionLowStock={lowStock}
          onClearAttention={onClearAttention}
          canManage={write('inventory.item.manage')}
        />
      )}
      {tab === 'suppliers' && <SupplierPanel {...panel} canManage={write('inventory.supplier.manage')} />}
      {tab === 'documents' && (
        <InventoryDocumentPanel
          {...panel}
          today={today}
          canCreate={write('inventory.document.create')}
          canPost={write('inventory.document.post')}
          canVoid={write('inventory.document.void')}
          canReadSuppliers={can('inventory.supplier.read')}
        />
      )}
      {tab === 'movements' && <StockMovementPanel {...panel} timeZone={accommodation.timeZone} />}
      {tab === 'orders' && (
        <ServiceOrderPanel
          {...panel}
          canCreate={write('inventory.service_order.create') && can('inventory.item.read')}
          canChargeBooking={!native && can('booking.booking.read')}
          canChargeReservation={native && can('reservation.reservation.read')}
          canUpdate={write('inventory.service_order.update')}
        />
      )}
    </YStack>
  );
}
