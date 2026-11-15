import * as Notifications from 'expo-notifications';

export const staffChannelId = 'staff-notifications';
// Android lists the channel in system settings, so app wiring renames it with the in-app language.
let staffChannelName = 'Thông báo nhân viên';
export const createStaffChannel = () =>
  Notifications.setNotificationChannelAsync(staffChannelId, {
    name: staffChannelName,
    importance: Notifications.AndroidImportance.HIGH,
  });
/** Renaming keeps the user's Android sound/importance choices; a missing channel is created later on demand. */
export async function nameStaffChannel(name: string) {
  staffChannelName = name;
  if (await Notifications.getNotificationChannelAsync(staffChannelId)) await createStaffChannel();
}
