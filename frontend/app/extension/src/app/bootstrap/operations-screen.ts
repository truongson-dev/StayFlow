import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { MyAccess } from '@repo/entities/access';
import type { Identity } from '@repo/entities/session';
import type { NavigationState } from '@/shared/lib';
import type { OperationTab } from '@/widgets/operations-shell';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { OperationsAbilities } from './operations-abilities';
import type { Route } from './operations-route';

export type WorkspaceOperations = ReturnType<PlatformRuntime['operations']>;
export type WorkspaceDependencies = WorkspaceOperations['dependencies'];

/** What a route renders: its shell title, its tab and the page; a falsy page means the access no longer allows it. */
export interface OperationsScreen {
  title: string;
  page: ReactNode;
  tab: OperationTab | null;
}

/** What every screen group reads from the workspace: the hotel scope, the actor and how to move between screens. */
export interface ScreenContext {
  dependencies: WorkspaceDependencies;
  identity: Identity;
  /** The access in force: narrowed off duty. */
  access: MyAccess;
  allowed: (code: string) => boolean;
  abilities: OperationsAbilities;
  isStaff: boolean;
  timeZone: string;
  popupActive: boolean;
  push: (next: Route) => void;
  navigate: (action: () => void) => void;
  setRoutes: Dispatch<SetStateAction<Route[]>>;
  setNavigation: Dispatch<SetStateAction<NavigationState>>;
  reportTitle: Dispatch<SetStateAction<string | null>>;
  reportBack: (handler: (() => void) | null) => void;
  openChannelStream: (channelId: string) => () => void;
}
