import {
  Archive,
  Bed,
  Building,
  CalendarClock,
  ClipboardPen,
  DoorOpen,
  History,
  Layers,
  ListChecks,
  LogIn,
  LogOut,
  MessageSquareText,
  Mic,
  MicOff,
  QrCode,
  Trash2,
  Clock,
  UserRound,
  Users,
  CheckCircle,
  Plus,
} from '@di/ui';
import { activityIcon } from '../lib/activity-presentation';

const glyphs = {
  shift: Clock,
  claim: UserRound,
  assign: Users,
  complete: CheckCircle,
  create: Plus,
  arrival: LogIn,
  departure: LogOut,
  calendar: CalendarClock,
  qr: QrCode,
  edit: ClipboardPen,
  channel: MessageSquareText,
  archive: Archive,
  voiceOpen: Mic,
  voiceClose: MicOff,
  building: Building,
  floor: Layers,
  bed: Bed,
  status: ListChecks,
  room: DoorOpen,
  delete: Trash2,
  history: History,
};

export function ActivityIcon({ item }: { item: Parameters<typeof activityIcon>[0] }) {
  const name = activityIcon(item);
  const Icon = glyphs[name as keyof typeof glyphs];
  return <Icon size={20} color="$operationsTextThemed" />;
}
