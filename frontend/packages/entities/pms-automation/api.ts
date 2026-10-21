import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { navigationEdgeSchema, navigationNodeSchema, navigationRecipeSchema } from './schemas';

const TIMEOUT_MS = 40_000;
/** Every PMS automation call gives up after 40 s, whatever else cancels it. */
export const pmsAutomationSignal = (signal?: AbortSignal) =>
  signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS);

/** `/api/pms-automation/accommodations/{id}`: the base of the recipe and run endpoints of one hotel. */
export const pmsAutomationPath = (accommodationId: string) =>
  `/api/pms-automation/accommodations/${encodeURIComponent(accommodationId)}`;
export const recipesPath = (accommodationId: string) => `${pmsAutomationPath(accommodationId)}/recipes`;
export const runsPath = (accommodationId: string) => `${pmsAutomationPath(accommodationId)}/runs`;
export const runPath = (accommodationId: string, runId: string) =>
  `${runsPath(accommodationId)}/${encodeURIComponent(runId)}`;

/** Reads of one hotel's PMS automation: its reading recipes and the screens a run learned. */
export function pmsAutomationReadApi(client: HttpClient, accommodationId: string) {
  return {
    /** The draft and the active recipe of a PMS origin, when there are. */
    async recipes(origin: string, signal: AbortSignal) {
      return unwrapApiResult(
        await client.request(
          `${recipesPath(accommodationId)}?origin=${encodeURIComponent(origin)}`,
          z.array(navigationRecipeSchema).max(2),
          { signal: pmsAutomationSignal(signal) },
        ),
      );
    },
    /** The screens and routes the server keeps for a run's PMS origin. */
    async graph(runId: string, signal: AbortSignal) {
      return unwrapApiResult(
        await client.request(
          `${runPath(accommodationId, runId)}/graph`,
          z.object({ nodes: z.array(navigationNodeSchema), edges: z.array(navigationEdgeSchema) }),
          { signal: pmsAutomationSignal(signal) },
        ),
      );
    },
  };
}
