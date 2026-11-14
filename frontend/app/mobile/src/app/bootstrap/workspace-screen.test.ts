import { describe, expect, it } from 'vitest';
import {
  selectedNavigationTab,
  workspaceKeyboardAvoidanceBehavior,
  workspaceKeyboardContentInset,
  workspaceNavigationVisible,
} from './workspace-screen';

describe('workspace navbar visibility', () => {
  it('hides only while the channel keyboard is open', () => {
    expect(workspaceNavigationVisible('channel', true)).toBe(false);
    expect(workspaceNavigationVisible('channel', false)).toBe(true);
    expect(workspaceNavigationVisible('settings', true)).toBe(true);
    expect(workspaceNavigationVisible('task', false)).toBe(false);
  });
});

describe('workspace keyboard avoidance', () => {
  it('shrinks iOS chat viewports so their composer remains above the keyboard', () => {
    expect(workspaceKeyboardAvoidanceBehavior('channel', true)).toBe('height');
    expect(workspaceKeyboardAvoidanceBehavior('task', true)).toBe('height');
  });

  it('keeps Android chat in flex layout after hiding the keyboard instead of restoring the previous screen height', () => {
    expect(workspaceKeyboardAvoidanceBehavior('channel', false)).toBe('padding');
    expect(workspaceKeyboardAvoidanceBehavior('task', false)).toBe('padding');
  });

  it('keeps padding avoidance for non-chat screens', () => {
    for (const ios of [true, false]) {
      expect(workspaceKeyboardAvoidanceBehavior('home', ios)).toBe('padding');
      expect(workspaceKeyboardAvoidanceBehavior('settings', ios)).toBe('padding');
    }
  });

  it('pins the iOS channel composer above the measured keyboard and safe area', () => {
    expect(workspaceKeyboardContentInset('channel', true, true, 336, 34)).toBe(310);
    expect(workspaceKeyboardContentInset('channel', true, false, 336, 34)).toBe(8);
    expect(workspaceKeyboardContentInset('channel', false, true, 336, 34)).toBe(0);
    expect(workspaceKeyboardContentInset('settings', true, true, 336, 34)).toBe(0);
  });
});

describe('selected navbar tab', () => {
  it('highlights the tab that opens the screen', () => {
    expect(selectedNavigationTab('home', false)).toBe('home');
    expect(selectedNavigationTab('notifications', false)).toBe('notifications');
    expect(selectedNavigationTab('settings', false)).toBe('settings');
    expect(selectedNavigationTab('channel', false)).toBe('channels');
    expect(selectedNavigationTab('scan-checkin', false)).toBe('check-in');
    expect(selectedNavigationTab('tasks', false)).toBe('tasks');
    expect(selectedNavigationTab('history', false)).toBe('tasks');
  });
  it('highlights management for staff screens only when the management tab is shown', () => {
    for (const name of ['staff', 'staff-detail', 'create-staff', 'staff-access', 'staff-activity'] as const) {
      expect(selectedNavigationTab(name, true)).toBe('management');
      expect(selectedNavigationTab(name, false)).toBeNull();
    }
  });
  it('highlights nothing on a screen no tab opens', () => {
    expect(selectedNavigationTab('task', true)).toBeNull();
    expect(selectedNavigationTab('reservation', true)).toBeNull();
  });
});
