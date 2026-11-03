import type { HotelSettingsGroup } from '@/shared/ui';

export const settingsGroups: readonly {
  id: HotelSettingsGroup;
  title: string;
  icon: 'hotel' | 'operations' | 'stay' | 'finance';
}[] = [
  { id: 'general', title: 'Thông tin chung', icon: 'hotel' },
  { id: 'operations', title: 'Vận hành', icon: 'operations' },
  { id: 'stay', title: 'Lưu trú & Giá', icon: 'stay' },
  { id: 'finance', title: 'Tài chính & Hóa đơn', icon: 'finance' },
];
