import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ToastNotice } from '@di/ui';
import { subscribeGuestPushMutationOptions } from '@repo/features/manage-guest-web-push';
import { guestPushConfigQueryOptions } from '@repo/entities/notification';
import type { HttpClient } from '@repo/shared/api';
import {
  GuestPushPermissionDeclined,
  enableGuestPush,
  guestPushCapability,
  guestPushPermission,
  subscribeGuestPushEntry,
  guestPushPreferenceScope,
  hasGuestPushDecision,
  rememberGuestPushDecision,
  hasGuestPushSubscription,
} from '@/shared/platform';
import { useGuestText } from '@/shared/lib';

/** No consent overlay: use the existing entry action, then the browser's permission UI only. */
export function GuestPushEnrollment({
  client,
  sessionScope,
  accommodationId,
  reservationId,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  reservationId: string;
}) {
  const { t, locale } = useGuestText();
  const config = useQuery(guestPushConfigQueryOptions(client, sessionScope));
  const subscribe = useMutation(subscribeGuestPushMutationOptions(client));
  const [scope, setScope] = useState<string | null>(null);
  const [browserSubscribed, setBrowserSubscribed] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const attempted = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!config.data?.enabled || guestPushCapability() !== 'available') return;
    let active = true;
    void hasGuestPushSubscription()
      .then((value) => {
        if (active) setBrowserSubscribed(value);
      })
      .catch(() => {
        if (active) setBrowserSubscribed(false);
      });
    void guestPushPreferenceScope(accommodationId, reservationId)
      .then((key) => {
        if (active) setScope(key);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accommodationId, reservationId, config.data?.enabled]);
  const ready = Boolean(
    scope &&
    browserSubscribed !== null &&
    config.data?.enabled &&
    config.data.applicationServerKey &&
    guestPushCapability() === 'available' &&
    !(config.data.subscribed && browserSubscribed),
  );
  const enable = async (retry = false) => {
    if (!ready || !scope || !config.data?.applicationServerKey || pending.current || (!retry && attempted.current))
      return;
    if (guestPushPermission() !== 'granted' && hasGuestPushDecision(scope)) return;
    pending.current = true;
    attempted.current = true;
    setFailed(false);
    try {
      const subscription = await enableGuestPush(config.data.applicationServerKey);
      if (!alive.current) return;
      await subscribe.mutateAsync({ subscription, language: locale });
      if (!alive.current) return;
      setBrowserSubscribed(true);
      await config.refetch();
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof GuestPushPermissionDeclined) rememberGuestPushDecision(scope);
      else setFailed(true);
    } finally {
      pending.current = false;
    }
  };
  const action = useRef(enable);
  action.current = enable;
  useEffect(
    () =>
      subscribeGuestPushEntry(() => {
        void action.current();
      }),
    [],
  );
  useEffect(() => {
    if (ready && guestPushPermission() === 'granted') void action.current();
  }, [ready]);
  return failed ? (
    <ToastNotice
      tone="error"
      onDismiss={() => setFailed(false)}
      action={{ label: t('Thử lại'), onPress: () => void enable(true) }}
    >
      {t('Chưa cập nhật được thông báo. Vui lòng thử lại.')}
    </ToastNotice>
  ) : null;
}
