import type { RecipeSectionName } from '@repo/entities/pms-automation';
import type { RecipeReading } from '../recipe/run';
import type { PmsAgentActivity } from './agent';

/** The lists a person follows while DiAgent learns or reads; the hotel's details are read along the first. */
export const AGENT_LISTS = ['ROOM_TYPES', 'ROOMS'] as const satisfies readonly RecipeSectionName[];
export type AgentList = (typeof AGENT_LISTS)[number];

/**
 * What a person sees of a run: the lists it covers, the one it is on (one-based, past the last when all are read),
 * the section it is reading now, and what it found so far.
 */
export type AgentProgress = {
  lists: AgentList[];
  current: number;
  reading?: RecipeSectionName;
  found: AgentFinding[];
  /** The share of the run's lists read, from 0 to 1. */
  done: number;
};
/** One list read whole: how many room types (and their first names), or how many rooms on how many floors. */
export type AgentFinding =
  { section: 'ROOM_TYPES'; count: number; names: string[] } | { section: 'ROOMS'; count: number; floors?: number };

const NAMES_SHOWN = 4;

export function agentProgress(activity: Extract<PmsAgentActivity, { kind: 'LEARNING' | 'SYNCING' }>): AgentProgress {
  const covered = activity.kind === 'LEARNING' ? activity.sections : AGENT_LISTS;
  const lists = AGENT_LISTS.filter((list) => covered.includes(list));
  const found = activity.readings.flatMap(finding);
  const read = lists.filter((list) => found.some((item) => item.section === list)).length;
  return {
    lists,
    current: read + 1,
    ...(activity.section && !activity.readings.some((reading) => reading.section === activity.section)
      ? { reading: activity.section }
      : {}),
    found,
    done: lists.length ? read / lists.length : 0,
  };
}

function finding(reading: RecipeReading): AgentFinding[] {
  if (reading.section === 'ROOM_TYPES') {
    const names = reading.records.flatMap((record) => (record.name?.trim() ? [record.name.trim()] : []));
    return [{ section: 'ROOM_TYPES', count: reading.records.length, names: names.slice(0, NAMES_SHOWN) }];
  }
  if (reading.section === 'ROOMS') {
    const floors = new Set(reading.records.flatMap((record) => (record.floor?.trim() ? [record.floor.trim()] : [])));
    return [{ section: 'ROOMS', count: reading.records.length, ...(floors.size ? { floors: floors.size } : {}) }];
  }
  return [];
}
