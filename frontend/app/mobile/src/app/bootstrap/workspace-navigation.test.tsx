import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const { mobileNavigation } = vi.hoisted(() => ({ mobileNavigation: vi.fn(() => null) }));
vi.mock('../../widgets/mobile-navigation', () => ({ MobileNavigation: mobileNavigation }));

import { WorkspaceNavigation } from './workspace-navigation';

beforeEach(() => mobileNavigation.mockClear());

it('removes the bottom navigation from the channel layout while the keyboard is open', () => {
  const result = WorkspaceNavigation({
    workspaceMounted: true,
    screen: { name: 'channel' } as never,
    keyboardVisible: true,
    channelPickerOpen: false,
    updateAvailable: false,
    busy: false,
    voice: {} as never,
    onTalkUnavailable: vi.fn(),
    rights: {
      managementNavigation: false,
      compactStaffNavigation: false,
      canReadChannels: true,
      canScanCheckin: false,
      canReadTasks: false,
    },
    recipientId: null,
    unreadCount: 0,
    closeChannelPicker: vi.fn(),
    toggleChannelPicker: vi.fn(),
    setScreens: vi.fn(),
    open: vi.fn(),
  });

  expect(result).toBeNull();
  expect(mobileNavigation).not.toHaveBeenCalled();
});

it('keeps compact staff navigation to home, radio and settings', () => {
  const result = WorkspaceNavigation({
    workspaceMounted: true,
    screen: { name: 'home' },
    keyboardVisible: false,
    channelPickerOpen: false,
    updateAvailable: false,
    busy: false,
    voice: {} as never,
    onTalkUnavailable: vi.fn(),
    rights: {
      managementNavigation: true,
      compactStaffNavigation: true,
      canReadChannels: true,
      canScanCheckin: true,
      canReadTasks: true,
    },
    recipientId: 'recipient',
    unreadCount: 3,
    closeChannelPicker: vi.fn(),
    toggleChannelPicker: vi.fn(),
    setScreens: vi.fn(),
    open: vi.fn(),
  });

  const props = (
    result as ReactElement<{
      onHome?: () => void;
      onChannels?: () => void;
      onSettings?: () => void;
      onManagement?: () => void;
      onCheckIn?: () => void;
      onTasks?: () => void;
      onNotifications?: () => void;
    }>
  ).props;
  expect(props?.onHome).toBeTypeOf('function');
  expect(props?.onChannels).toBeTypeOf('function');
  expect(props?.onSettings).toBeTypeOf('function');
  expect(props?.onManagement).toBeUndefined();
  expect(props?.onCheckIn).toBeUndefined();
  expect(props?.onTasks).toBeUndefined();
  expect(props?.onNotifications).toBeUndefined();
});
