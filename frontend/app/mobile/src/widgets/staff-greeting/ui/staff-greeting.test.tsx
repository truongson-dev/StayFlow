import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import type { Identity } from '@repo/entities/session';

vi.mock('../../../shared/mobile-ui', () => ({
  Stack: 'Stack',
  StaffRoleAvatar: 'StaffRoleAvatar',
  Text: 'Text',
  XStack: 'XStack',
}));
vi.mock('../../../shared/lib', () => ({
  useMobileIconFrame: () => ({ darkFrame: {} }),
  useMobileText: () => ({
    t: (value: string, replacement?: string) => (replacement ? value.replace('{0}', replacement) : value),
  }),
}));

import { StaffGreeting } from './staff-greeting';

type GreetingElement = ReactElement<{
  children?: ReactNode;
  role?: string;
  size?: number;
  fontSize?: number;
  fontWeight?: string;
  numberOfLines?: number;
  ellipsizeMode?: string;
}>;

function elements(node: ReactNode): GreetingElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<GreetingElement['props']>(node)) return [];
  return [node, ...elements(node.props.children)];
}

it('shows the real owner name in the compact prominent dashboard header', () => {
  const identity = {
    type: 'OWNER',
    id: 'owner-1',
    accommodationId: 'hotel-1',
    email: 'owner@example.test',
    name: 'Hồ Thị Mỹ Duyên',
    phone: null,
    roleCodes: [],
    permissionCodes: [],
    accommodationName: null,
    roomCode: null,
  } satisfies Identity;
  const tree = elements(StaffGreeting({ identity, prominent: true }));
  const avatar = tree.find((node) => node.type === 'StaffRoleAvatar');
  const title = tree.find((node) => node.type === 'Text' && node.props.children === 'Chào Hồ Thị Mỹ Duyên');

  expect(avatar?.props).toMatchObject({ role: 'owner', size: 44 });
  expect(title?.props).toMatchObject({ fontSize: 18, fontWeight: '700', numberOfLines: 1, ellipsizeMode: 'tail' });
});

it('shows the receptionist avatar and role label for receptionists', () => {
  const identity = {
    type: 'STAFF',
    id: 'staff-receptionist-1',
    accommodationId: 'hotel-1',
    email: 'receptionist@example.test',
    name: 'Nguyễn Văn An',
    phone: null,
    roleCodes: ['receptionist'],
    permissionCodes: [],
    accommodationName: null,
    roomCode: null,
  } satisfies Identity;
  const tree = elements(StaffGreeting({ identity }));
  const avatar = tree.find((node) => node.type === 'StaffRoleAvatar');
  const roleText = tree.find((node) => node.type === 'Text' && node.props.children === 'Lễ tân');

  expect(avatar?.props).toMatchObject({ role: 'receptionist', size: 44 });
  expect(roleText).toBeDefined();
});
