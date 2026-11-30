import {
  Bed,
  Calendar,
  Clipboard,
  Clock,
  DoorOpen,
  History,
  LogOut,
  MessageSquareText,
  Package,
  Settings,
  Shield,
  Ticket,
  User,
  Wallet,
} from '@di/ui';
import { auditGroup } from '../model/audit-copy';
import styles from './hotel-audit.module.css';

const icons = {
  booking: Calendar,
  stay: DoorOpen,
  checkout: LogOut,
  pricing: Ticket,
  guest: User,
  task: Clipboard,
  service: Wallet,
  finance: Wallet,
  inventory: Package,
  property: Bed,
  staff: Shield,
  shift: Clock,
  einvoice: Clipboard,
  configuration: Settings,
  communication: MessageSquareText,
};
export function AuditActivityIcon({
  actionCode,
  group,
  small = false,
}: {
  actionCode?: string;
  group?: string;
  small?: boolean;
}) {
  const category = group ?? auditGroup(actionCode ?? '');
  const Icon = icons[category as keyof typeof icons] ?? History;
  return (
    <span
      className={`${styles.activityIcon} ${small ? styles.activityIconSmall : ''}`}
      data-group={category}
      aria-hidden="true"
    >
      <Icon size={small ? 16 : 20} color="$primary" />
    </span>
  );
}
