import type { MyAccess } from '@repo/entities/access';
import type { Accommodation } from '@repo/entities/property';
import type { CurrentWorkShiftView } from '@repo/entities/staff';
import type { HttpClient } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import type { useMobileText } from '../../shared/lib';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { useAppUpdateSurfaces } from './use-app-update-surfaces';
import type { ChannelPicker } from './use-channel-picker';
import type { useCommunication } from './use-communication';
import type { useEndShift } from './use-end-shift';
import type { ScreenStack } from './use-screen-stack';
import type { useWorkspaceAccount } from './use-workspace-account';
import type { useWorkspaceDutyAdmission } from './use-workspace-duty';
import type { WorkspaceFeatures } from './use-workspace-features';
import type { useWorkspaceInbox } from './use-workspace-inbox';
import type { useWorkspaceSignOut } from './use-workspace-sign-out';
import type { WorkspaceRights } from './workspace-rights';

/**
 * Text helpers read once by the workspace above the hotel time-zone provider and handed down, so every screen group
 * formats errors exactly as the workspace does.
 */
export type WorkspaceText = Pick<ReturnType<typeof useMobileText>, 't' | 'message' | 'errorText'>;

/** The hotel-scoped contract every page and widget of the workspace receives. */
export type WorkspaceDependencies = {
  client: HttpClient;
  queryClient: PlatformRuntime['queryClient'];
  sessionScope: string;
  accommodationId: string;
  multipart: PlatformRuntime['multipart'];
};

/** Everything the workspace body composes its screens from; each screen group takes the part it needs. */
export type WorkspaceView = {
  runtime: PlatformRuntime;
  scope: string;
  /** The session client; operational pages use the admission-aware client inside `dependencies`. */
  client: HttpClient;
  dependencies: WorkspaceDependencies;
  apiBaseUrl: string;
  imageHeaders: Record<string, string>;
  account: ReturnType<typeof useWorkspaceAccount>;
  /** The access in force: undefined until the workspace is admitted. */
  access: MyAccess | undefined;
  accommodation: Accommodation | undefined;
  admission: ReturnType<typeof useWorkspaceDutyAdmission>;
  duty: CurrentWorkShiftView;
  endingShift: boolean;
  stack: ScreenStack;
  rights: WorkspaceRights;
  screenAllowed: boolean;
  features: WorkspaceFeatures | null;
  communication: ReturnType<typeof useCommunication>;
  picker: ChannelPicker;
  inbox: ReturnType<typeof useWorkspaceInbox>;
  signOuts: ReturnType<typeof useWorkspaceSignOut>;
  endShift: ReturnType<typeof useEndShift>;
  updates: ReturnType<typeof useAppUpdateSurfaces>;
  processActivityError: Message | null;
  today: string | null;
  foreground: boolean;
  navigationBusy: boolean;
  onShowGuide: () => void;
  onSupport: () => void;
  text: WorkspaceText;
};
