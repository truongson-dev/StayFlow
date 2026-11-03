import type { RecordField } from '@di/ui/record-detail.web';
import type { AssistantRecord } from '@repo/features/view-assistant-record';
import { taskCategoryLabels, taskStatusLabels } from '@repo/entities/task';
import type { Folio } from '@repo/entities/folio';
import type { Einvoice } from '@repo/entities/einvoice';
import type { InventoryDocument } from '@repo/entities/inventory';
import type { useConsoleText } from '@/shared/i18n';

type Text = Pick<ReturnType<typeof useConsoleText>, 't' | 'message'>;
export type RecordContent =
  | { kind: 'fields'; title: string; fields: RecordField[] }
  | { kind: 'invoice'; invoice: Einvoice }
  | { kind: 'document'; document: InventoryDocument; items: Map<string, { name: string }> };

const folioRows = ({ subtotal, vat, total, paid, balance }: Folio): [string, number][] => [
  ['Tạm tính', subtotal],
  ['Thuế VAT', vat],
  ['Tổng', total],
  ['Đã thanh toán', paid],
  ['Còn lại', balance],
];

/** How each kind of cited record reads in the drawer: labelled rows, or the invoice and stock document layouts. */
export function recordContent(
  record: AssistantRecord,
  { t, message }: Text,
  money: (value: number) => string,
  time: (value: string) => string,
): RecordContent {
  const fields = (title: string, rows: [string, string | number | null | undefined][]): RecordContent => ({
    kind: 'fields',
    title,
    fields: rows.map(([label, value]) => ({ label: t(label), value: value ?? '—' })),
  });
  switch (record.type) {
    case 'STAFF': {
      const { person } = record;
      return fields(person.name, [
        ['Trạng thái', t(person.active ? 'Đang hoạt động' : 'Ngừng hoạt động')],
        ['Email', person.email],
        ['Điện thoại', person.phone],
      ]);
    }
    case 'ROOM':
      return fields(t('Phòng {0}', record.room.code), [
        ['Tên phòng', record.room.name],
        ['Trạng thái', t(record.status.name)],
      ]);
    case 'INVENTORY_ITEM': {
      const { item } = record;
      return fields(item.name, [
        ['Mã', item.code],
        ['Tồn kho', `${item.stock} ${item.unit}`],
        ['Ngưỡng sắp hết', item.lowThreshold],
        ['Giá bán', money(item.price)],
      ]);
    }
    case 'RESERVATION': {
      const { stay } = record;
      return fields(stay.code, [
        ['Phòng', stay.roomCode],
        ['Hạng phòng', stay.roomTypeName],
        ['Nhận phòng', time(stay.checkIn)],
        ['Trả phòng', time(stay.checkOut)],
        [
          'Khách lưu trú',
          stay.occupants
            .map((person) => person.fullName)
            .filter(Boolean)
            .join(', ') || '—',
        ],
      ]);
    }
    case 'TASK': {
      const { task } = record;
      return fields(t('Công việc'), [
        ['Nội dung', task.content],
        ['Nhóm', message(taskCategoryLabels[task.category])],
        ['Trạng thái', message(taskStatusLabels[task.status])],
        ['Tạo lúc', time(task.createdAt)],
      ]);
    }
    case 'DEBT': {
      const { debt } = record;
      return fields(debt.code, [
        ['Đối tác', debt.partyName],
        ['Loại', t(debt.kind === 'AR' ? 'Phải thu' : 'Phải trả')],
        ['Tổng', money(debt.total)],
        ['Đã thanh toán', money(debt.settled)],
        ['Còn lại', money(debt.remaining)],
        ['Hạn thanh toán', debt.dueDate],
      ]);
    }
    case 'BOOKING_FOLIO':
      return fields(
        t('Chi phí'),
        folioRows(record.folio).map(([label, value]) => [label, money(value)]),
      );
    case 'RESERVATION_FOLIO':
      return fields(
        t('Chi phí'),
        record.accounts.flatMap((folio) =>
          folioRows(folio).map(([label, value]): [string, string] => [label, money(value)]),
        ),
      );
    case 'SERVICE_ORDER': {
      const { order } = record;
      return fields(order.code, [
        ['Tổng', money(order.total)],
        ...order.items.map((item): [string, string] => [
          item.itemName,
          t('{0} × {1}', [String(item.qty), money(item.unitPrice)]),
        ]),
      ]);
    }
    case 'EINVOICE':
      return { kind: 'invoice', invoice: record.invoice };
    case 'INVENTORY_DOCUMENT': {
      const items = new Map<string, { name: string }>();
      for (const id of new Set(record.document.lines.map((line) => line.itemId)))
        items.set(id, record.items.get(id) ?? { name: t('Mặt hàng') });
      return { kind: 'document', document: record.document, items };
    }
  }
}
