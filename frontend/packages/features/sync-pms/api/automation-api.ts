import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  navigationDecisionSchema,
  navigationEdgeSchema,
  navigationNodeSchema,
  navigationRecipeSchema,
  navigationRunSchema,
  pmsAutomationReadApi,
  pmsAutomationSignal,
  recipesPath,
  runPath,
  runsPath,
  type NavigationDecisionRequest,
  type NavigationEvidence,
  type NavigationInterruption,
  type NavigationLearning,
  type NavigationOutcome,
  type RecipeSection,
} from '@repo/entities/pms-automation';

/** Reading recipes of one hotel's PMS origin: learned as a draft, confirmed by a person, then read by code. */
export function recipeApi(client: HttpClient, accommodationId: string) {
  const base = recipesPath(accommodationId);
  const reads = pmsAutomationReadApi(client, accommodationId);
  return {
    /** The draft and the active recipe, when there are. */
    list: reads.recipes,
    /** Saves the learned sections as the new draft; the server copies their routes from the learned graph. */
    async draft(origin: string, sections: readonly RecipeSection[], signal: AbortSignal) {
      return unwrapApiResult(
        await client.request(base, navigationRecipeSchema, {
          method: 'POST',
          json: { origin, sections },
          signal: pmsAutomationSignal(signal),
        }),
      );
    },
    /** Makes the draft `version` with content `hash` the active recipe. */
    async confirm(origin: string, version: number, hash: string, signal: AbortSignal) {
      return unwrapApiResult(
        await client.request(`${base}/${version}/confirm`, navigationRecipeSchema, {
          method: 'POST',
          json: { origin, hash },
          signal: pmsAutomationSignal(signal),
        }),
      );
    },
  };
}

export function navigationApi(client: HttpClient, accommodationId: string) {
  const reads = pmsAutomationReadApi(client, accommodationId);
  return {
    /**
     * `expect` lists what the goal screen shows (records, columns, labels); empty for a free-text goal. With `recipe`
     * (the active recipe version, a section's goal and facts) the server answers the run's decisions from the recipe.
     */
    async start(origin: string, goal: string, expect: readonly string[], signal: AbortSignal, recipe?: number) {
      return unwrapApiResult(
        await client.request(runsPath(accommodationId), navigationRunSchema, {
          method: 'POST',
          json: { origin, goal, expect, requestId: crypto.randomUUID(), ...(recipe ? { recipe } : {}) },
          signal: pmsAutomationSignal(signal),
        }),
      );
    },
    forRun(id: string) {
      const path = runPath(accommodationId, id);
      return {
        graph: (signal: AbortSignal) => reads.graph(id, signal),
        async describe(evidence: NavigationEvidence, previous: string | undefined, signal: AbortSignal) {
          return unwrapApiResult(
            await client.request(`${path}/nodes`, navigationNodeSchema.extend({ charged: z.boolean() }), {
              method: 'POST',
              json: { evidence, previous },
              signal: pmsAutomationSignal(signal),
            }),
          );
        },
        async decide(request: NavigationDecisionRequest, signal: AbortSignal) {
          return unwrapApiResult(
            await client.request(`${path}/decisions`, navigationDecisionSchema, {
              method: 'POST',
              json: request,
              signal: pmsAutomationSignal(signal),
            }),
          );
        },
        async learn(input: NavigationLearning, signal: AbortSignal) {
          return unwrapApiResult(
            await client.request(`${path}/transitions`, navigationEdgeSchema, {
              method: 'POST',
              json: input,
              signal: pmsAutomationSignal(signal),
            }),
          );
        },
        async finish(outcome: NavigationOutcome, interruptions: NavigationInterruption[] = []) {
          unwrapApiResult(
            await client.requestVoid(`${path}/finish`, {
              method: 'POST',
              json: { outcome, interruptions },
              signal: pmsAutomationSignal(),
            }),
          );
        },
      };
    },
  };
}
