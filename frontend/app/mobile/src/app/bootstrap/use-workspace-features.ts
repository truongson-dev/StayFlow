import { useEffect } from 'react';
import type { PlatformRuntime } from '../providers/platform-runtime';

export type WorkspaceOperations = ReturnType<PlatformRuntime['operations']>;
export type WorkspaceFeatures = {
  operations: WorkspaceOperations;
  createStaff: ReturnType<WorkspaceOperations['createStaff']>;
  businessPolicy: ReturnType<WorkspaceOperations['configureBusinessPolicy']>;
  systemFlag: ReturnType<WorkspaceOperations['configureSystemFlag']>;
};

/** Connects the hotel-scoped operations once the runtime is out of its transition and disposes them on change. */
export function useWorkspaceFeatures({
  runtime,
  scope,
  accommodationId,
  canRequest,
  onConnect,
}: {
  runtime: PlatformRuntime;
  scope: string;
  accommodationId: string;
  canRequest: (method: string) => boolean;
  onConnect: (features: WorkspaceFeatures) => void;
}) {
  useEffect(() => {
    let operations: WorkspaceOperations | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function connect() {
      if (runtime.getSessionScope() !== scope || !accommodationId) return;
      if (runtime.isTransitioning || runtime.resources.cleaning) {
        timer = setTimeout(connect, 50);
        return;
      }
      operations = runtime.operations(accommodationId, canRequest);
      onConnect({
        operations,
        createStaff: operations.createStaff(),
        businessPolicy: operations.configureBusinessPolicy(),
        systemFlag: operations.configureSystemFlag(),
      });
    }
    timer = setTimeout(connect, 0);
    return () => {
      clearTimeout(timer);
      operations?.dispose();
    };
  }, [runtime, scope, accommodationId, canRequest]);
}
