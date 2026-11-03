import type { useSearchParams } from 'next/navigation';
import type { Identity } from '@repo/entities/session';
import type { RoomTypeWorkflow } from '@/pages/owner-rooms';
import type { ConsoleRuntime } from '../providers/runtime';
import type { RecordNavigation } from './use-record-navigation';
import type { WorkspaceAccess } from './use-workspace-access';

/** Everything the workspace has resolved for the screen at `path`; each screen group takes what its pages need. */
export type WorkspaceScreenContext = {
  runtime: ConsoleRuntime;
  sessionScope: string;
  identity: Identity;
  access: WorkspaceAccess;
  /** The screen on show: the address when allowed, otherwise the persona's fallback. */
  path: string;
  /** The part of `path` after its section, which a page reads as its own sub-route. */
  view: string;
  searchParams: ReturnType<typeof useSearchParams>;
  navigate: (path: string) => void;
  /** The session dependencies spread into every page. */
  deps: { client: ConsoleRuntime['client']; sessionScope: string; getScope: ConsoleRuntime['getScope'] };
  /** Answers from the effective hotel permission codes (the Owner holds all of them). */
  can: (permission: string) => boolean;
  canImportData: boolean;
  hotelTimeZone: string;
  /** The hotel PMS back-office pages run in, once its record is loaded. */
  backOffice: NonNullable<WorkspaceAccess['accommodation']> | undefined;
  /** The hotel operations run in: the Staff's own hotel or the Owner's selected one. */
  operationsHotelId: string | undefined;
  /** The guided tour is on screen. */
  guideMode: boolean;
  showGuide: () => void;
  records: RecordNavigation;
  roomTypeWorkflow: RoomTypeWorkflow;
};
