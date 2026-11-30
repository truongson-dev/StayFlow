import type { Dispatch, SetStateAction } from 'react';
import { MobileNavigation } from '../../widgets/mobile-navigation';
import type { useNavbarVoice } from './use-navbar-voice';
import type { WorkspaceRights } from './workspace-rights';
import { selectedNavigationTab, workspaceNavigationVisible, type Screen } from './workspace-screen';

/** The bottom navbar of an admitted workspace: removed from layout while chat owns the keyboard viewport. */
export function WorkspaceNavigation({
  workspaceMounted,
  screen,
  keyboardVisible,
  channelPickerOpen,
  updateAvailable,
  busy,
  voice,
  onTalkUnavailable,
  rights,
  recipientId,
  unreadCount,
  closeChannelPicker,
  toggleChannelPicker,
  setScreens,
  open,
}: {
  workspaceMounted: boolean;
  screen: Screen;
  keyboardVisible: boolean;
  channelPickerOpen: boolean;
  updateAvailable: boolean;
  busy: boolean;
  voice: ReturnType<typeof useNavbarVoice>;
  onTalkUnavailable: () => void;
  rights: Pick<
    WorkspaceRights,
    'managementNavigation' | 'compactStaffNavigation' | 'canReadChannels' | 'canScanCheckin' | 'canReadTasks'
  >;
  recipientId: string | null;
  unreadCount: number | undefined;
  closeChannelPicker: () => void;
  toggleChannelPicker: () => void;
  setScreens: Dispatch<SetStateAction<Screen[]>>;
  open: (next: Screen) => void;
}) {
  if (!workspaceMounted || !workspaceNavigationVisible(screen.name, keyboardVisible)) return null;

  return (
    <MobileNavigation
      updateAvailable={updateAvailable}
      busy={busy}
      channelSelected={voice.channelSelected}
      canTalk={voice.canTalk}
      transmitting={voice.transmitting}
      connecting={voice.connecting}
      starting={voice.starting}
      getAudioLevel={voice.getAudioLevel}
      onTalkStart={voice.start}
      onTalkEnd={voice.stop}
      onTalkUnavailable={onTalkUnavailable}
      selected={channelPickerOpen ? 'channels' : selectedNavigationTab(screen.name, rights.managementNavigation)}
      onHome={() => {
        closeChannelPicker();
        setScreens([{ name: 'home' }]);
      }}
      onNotifications={
        !rights.compactStaffNavigation && workspaceMounted && recipientId
          ? () => {
              closeChannelPicker();
              if (screen.name !== 'notifications') open({ name: 'notifications' });
            }
          : undefined
      }
      unreadCount={unreadCount}
      onSettings={() => {
        closeChannelPicker();
        if (screen.name !== 'settings') open({ name: 'settings' });
      }}
      onManagement={
        !rights.compactStaffNavigation && rights.managementNavigation
          ? () => {
              closeChannelPicker();
              setScreens([{ name: 'home' }, { name: 'staff' }]);
            }
          : undefined
      }
      onChannels={rights.canReadChannels ? toggleChannelPicker : undefined}
      onCheckIn={
        !rights.compactStaffNavigation && rights.canScanCheckin
          ? () => {
              closeChannelPicker();
              setScreens([{ name: 'home' }, { name: 'scan-checkin' }]);
            }
          : undefined
      }
      onTasks={
        !rights.compactStaffNavigation && rights.canReadTasks
          ? () => {
              closeChannelPicker();
              setScreens([{ name: 'home' }, { name: 'tasks' }]);
            }
          : undefined
      }
    />
  );
}
