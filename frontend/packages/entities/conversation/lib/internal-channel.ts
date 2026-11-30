import type { Channel } from '../model/conversation';

/**
 * An internal channel: staff talk in it and it opens voice. A task chat (`taskId`) and a guest checkout chat
 * (`checkoutReservationId`) belong to their own flows: no voice, no channel management. A checkout chat still shows in
 * the mobile channel list of a viewer the backend lets read it.
 */
export function isInternalChannel(channel: Pick<Channel, 'taskId' | 'checkoutReservationId'>): boolean {
  return channel.taskId === null && !channel.checkoutReservationId;
}
