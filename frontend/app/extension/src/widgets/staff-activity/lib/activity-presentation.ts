type Activity = { action: string; details?: Record<string, string> };
const icons = {
  'reservation.qr.generate': 'qr',
  'task.task.edited': 'edit',
  'communication.channel.update': 'channel',
  'communication.channel.archive': 'archive',
  'communication.voice.open': 'voiceOpen',
  'communication.voice.close': 'voiceClose',
  'property.accommodation.update': 'building',
  'property.floor.update': 'floor',
  'property.room_type.update': 'bed',
  'property.room_status.update': 'status',
  'property.room.update': 'room',
  'property.floor.delete': 'delete',
  'property.room_type.delete': 'delete',
  'property.room_status.delete': 'delete',
  'property.room.delete': 'delete',
} as const;
const shiftActions = new Set(['WORK_SHIFT_STARTED', 'WORK_SHIFT_STOPPED', 'WORK_SHIFT_EXPIRED', 'WORK_SHIFT_EXTENDED']);

/** Display mapping only: never changes activity records or business decisions. Labels: `staffActivityLabel`. */
export function activityIcon({ action, details }: Activity) {
  if (action === 'reservation.reservation.update')
    return details?.operation === 'create' ? 'arrival' : details?.operation === 'close' ? 'departure' : 'calendar';
  if (action in icons) return icons[action as keyof typeof icons];
  if (shiftActions.has(action)) return 'shift';
  if (action === 'task.task.claim') return 'claim';
  if (action === 'task.task.assign' || action === 'task.task.assigned' || action === 'task.task.reassign')
    return 'assign';
  if (action === 'task.task.complete') return 'complete';
  if (action.endsWith('.create') || action.endsWith('.created')) return 'create';
  return 'history';
}
