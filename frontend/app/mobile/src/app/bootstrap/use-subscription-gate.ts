import { Platform } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { ownerSubscriptionUrl, subscriptionGate, type MyAccess } from '@repo/entities/access';
import type { Identity } from '@repo/entities/session';
import { openConsolePage } from '../../shared/platform';
import { appConfig } from '../config';

/** The plan gate of the hotel in use and the Owner's way out of it: the Console plan page. */
export function useSubscriptionGate({
  actorType,
  access,
  accommodationId,
}: {
  actorType: Identity['type'] | undefined;
  access: MyAccess | undefined;
  accommodationId: string;
}) {
  const gate = subscriptionGate(actorType, access, Platform.OS === 'ios' ? 'IOS' : 'ANDROID');
  // The server refuses a Staff's inbox, push and duty reads while the hotel has no usable plan (an Owner keeps the
  // inbox to read the renewal reminder); the gate dialog is the one answer, so nothing here asks again behind it.
  const staffPlanLocked = actorType === 'STAFF' && gate !== null;
  const choosePlan = useMutation({
    mutationFn: () => openConsolePage(ownerSubscriptionUrl(appConfig.consoleUrl, accommodationId)),
    retry: false,
    gcTime: 0,
  });
  return { gate, staffPlanLocked, choosePlan };
}
