import {
  guestOrderSettlementLabels,
  type GuestItemGroup,
  type GuestOrderSettlement,
} from '@repo/entities/guest-minimart';

// These return Vietnamese source copy; callers translate it at render so a language switch applies.

export function groupLabel(group: GuestItemGroup) {
  const labels: Record<GuestItemGroup, string> = {
    FNB: 'Ăn uống',
    MINIBAR: 'Minibar',
    SPA: 'Spa',
    LAUNDRY: 'Giặt ủi',
    TRANSPORT: 'Di chuyển',
    OTHER: 'Khác',
  };
  return labels[group];
}

export function settlementLabel(settlement: GuestOrderSettlement) {
  return guestOrderSettlementLabels[settlement].key;
}
