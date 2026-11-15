import { hasPermission, isTaskDispatcher, type MyAccess } from '@repo/entities/access';
import type { Identity } from '@repo/entities/session';
import { canAssignTask } from '@repo/features/assign-task';
import { canClaimTask } from '@repo/features/claim-task';
import { canOpenTaskChat, canWriteTaskChat } from '@repo/features/send-message';
import { TaskDetailPage, TasksPage } from '../../pages/tasks';
import { pickNativeMedia, pickNativeMediaFiles, releaseNativeMediaFiles } from '../../shared/platform';
import type { PlatformRuntime } from '../providers/platform-runtime';
import { createEvidenceCompletion } from '../workflows/complete-task-evidence';
import { TaskConversation } from './task-conversation';
import type { WorkspaceDependencies } from './workspace-context';
import type { Screen } from './workspace-screen';

/** A task opened full screen with its evidence and its chat; it owns its scrolling, outside the workspace scroll. */
export function TaskDetailScreen({
  id,
  runtime,
  dependencies,
  identity,
  access,
  canReadRooms,
  workspaceReady,
  onNavigationState,
  apiBaseUrl,
  imageHeaders,
}: {
  id: string;
  runtime: PlatformRuntime;
  dependencies: WorkspaceDependencies;
  identity: Identity;
  access: MyAccess;
  canReadRooms: boolean;
  workspaceReady: boolean;
  onNavigationState: (state: { busy: boolean; dirty: boolean }) => void;
  apiBaseUrl: string;
  imageHeaders: Record<string, string>;
}) {
  return (
    <TaskDetailPage
      key={id}
      dependencies={dependencies}
      id={id}
      onNavigationState={onNavigationState}
      staffId={identity.id}
      roleCodes={access.roleCodes}
      canClaim={canClaimTask}
      canComplete={identity.type === 'STAFF' && hasPermission(access, 'task.task.complete')}
      canAssign={(task) => canAssignTask(access, task)}
      canDispatch={isTaskDispatcher(access)}
      canOpenConversation={(task) => canOpenTaskChat(access, task)}
      canReadRooms={canReadRooms}
      renderConversation={(task, header, beforeComposer) => (
        <TaskConversation
          taskId={task.id}
          runtime={runtime}
          dependencies={dependencies}
          staffId={identity.id}
          // Only the holder follows the chat by joining it; an administrator reads and answers without subscribing.
          receiveNotifications={task.ownerStaffId === identity.id}
          writesEnabled={workspaceReady}
          canSend={canWriteTaskChat(access, task)}
          canEdit={hasPermission(access, 'communication.message.edit')}
          header={header}
          beforeComposer={beforeComposer}
          onPickMedia={pickNativeMediaFiles}
          onReleaseMedia={releaseNativeMediaFiles}
          apiBaseUrl={apiBaseUrl}
          imageHeaders={imageHeaders}
        />
      )}
      apiBaseUrl={apiBaseUrl}
      imageHeaders={imageHeaders}
      onPickEvidence={pickNativeMedia}
      onCompleteEvidence={createEvidenceCompletion(dependencies)}
    />
  );
}

/** The waiting/active task lists and the task history inside the workspace scroll. */
export function TaskListScreens({
  screen,
  dependencies,
  staffId,
  access,
  canReadTasks,
  canReadRooms,
  open,
}: {
  screen: Screen;
  dependencies: WorkspaceDependencies;
  staffId: string;
  access: MyAccess | undefined;
  canReadTasks: boolean;
  canReadRooms: boolean;
  open: (next: Screen) => void;
}) {
  return (
    (screen.name === 'tasks' || screen.name === 'history') &&
    canReadTasks && (
      <TasksPage
        key={screen.name === 'tasks' ? `tasks-${screen.tab ?? 'waiting'}` : screen.name}
        initialTab={screen.name === 'tasks' ? screen.tab : undefined}
        dependencies={dependencies}
        staffId={staffId}
        canClaim={canClaimTask}
        canReadRooms={canReadRooms}
        canReadFloors={hasPermission(access, 'property.floor.read')}
        history={screen.name === 'history'}
        onOpen={(id) => open({ name: 'task', id })}
      />
    )
  );
}
