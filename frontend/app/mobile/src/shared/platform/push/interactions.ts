import * as Notifications from 'expo-notifications';

/** Native SDK lifetime only; App supplies authorization and navigation decisions. */
export function subscribeNativeNotifications(options: {
  canPresent(data: unknown): boolean;
  onReceived(data: unknown): void;
  onResponse(data: unknown): Promise<void>;
  onError(error: unknown): void;
}) {
  let active = true;
  const handled = new Set<string>();
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const show = active && options.canPresent(notification.request.content.data);
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
  });
  const received = Notifications.addNotificationReceivedListener((notification) => {
    if (active) options.onReceived(notification.request.content.data);
  });
  function respond(response: Notifications.NotificationResponse) {
    const id = `${response.notification.request.identifier}:${response.actionIdentifier}`;
    if (!active || handled.has(id)) return;
    handled.add(id);
    void options.onResponse(response.notification.request.content.data).catch(options.onError);
    void Notifications.clearLastNotificationResponseAsync().catch(options.onError);
  }
  const responses = Notifications.addNotificationResponseReceivedListener(respond);
  void Notifications.getLastNotificationResponseAsync()
    .then((response) => {
      if (response) respond(response);
    })
    .catch(options.onError);
  return () => {
    active = false;
    received.remove();
    responses.remove();
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  };
}
