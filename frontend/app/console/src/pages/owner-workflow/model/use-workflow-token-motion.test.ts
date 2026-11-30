import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { processMapSchema, type ProcessActivity, type ProcessCaseStep } from '@repo/entities/process-map';
import { useWorkflowTokenMotion } from './use-workflow-token-motion';

const map = processMapSchema.parse({
  processId: 'process',
  processVersion: 1,
  name: 'Process',
  analysisEnabled: true,
  detection: null,
  nodes: ['a', 'a2', 'b', 'gateway', 'claimed'].map((id) => ({
    id,
    name: id,
    type: 'userTask',
    eventDefinition: null,
    bounds: { x: 0, y: 0, width: 10, height: 10 },
    labelBounds: null,
  })),
  edges: [
    { id: 'aa2', sourceId: 'a', targetId: 'a2', name: null, waypoints: [], labelBounds: null },
    { id: 'ab', sourceId: 'a', targetId: 'b', name: null, waypoints: [], labelBounds: null },
    { id: 'a2b', sourceId: 'a2', targetId: 'b', name: null, waypoints: [], labelBounds: null },
    { id: 'ag', sourceId: 'a', targetId: 'gateway', name: null, waypoints: [], labelBounds: null },
    { id: 'gc', sourceId: 'gateway', targetId: 'claimed', name: null, waypoints: [], labelBounds: null },
    { id: 'cb', sourceId: 'claimed', targetId: 'b', name: null, waypoints: [], labelBounds: null },
  ],
});
const stages = [
  { id: 'first', elementIds: ['a', 'a2'] },
  { id: 'second', elementIds: ['b'] },
];
const step = (
  elementId: string,
  sequence: number,
  status = 'ACTIVE',
  incomingFlowIds: string[] = [],
): ProcessCaseStep => ({
  elementId,
  sequence,
  status,
  incomingFlowIds,
  enteredAt: '2026-10-27T00:00:00Z',
});
const snapshot = (steps: ProcessCaseStep[], status = 'RUNNING'): ProcessActivity => ({
  activeTokens: {},
  cases: [{ caseId: 'case', status, lastSequence: Math.max(...steps.map((item) => item.sequence)), steps }],
});
type Frame = { activity: ProcessActivity; live?: boolean; finish?: boolean };

/** Real React state survives each frame; no timers, DOM or mocked entity board. */
function play(frames: Frame[]) {
  const results: ReturnType<typeof useWorkflowTokenMotion>[] = [];
  function Harness() {
    const [index, setIndex] = useState(0);
    const frame = frames[index];
    if (!frame) throw new Error('Missing test frame');
    const result = useWorkflowTokenMotion(map, frame.activity, frame.live ?? true, stages);
    results[index] = result;
    if (frame.finish && result.moves[0]) result.finishMove(result.moves[0].id);
    if (index < frames.length - 1) setIndex(index + 1);
    return null;
  }
  renderToStaticMarkup(createElement(Harness));
  return results;
}

describe('workflow token motion', () => {
  it('shows the initial snapshot standing without replaying its history', () => {
    const [result] = play([{ activity: snapshot([step('a', 1, 'COMPLETED'), step('b', 2, 'ACTIVE', ['ab'])]) }]);
    expect(result?.moves).toEqual([]);
    expect(result?.standingByStage.second).toEqual([
      { id: 'case:2', caseId: 'case', hue: expect.any(Number), paused: false },
    ]);
  });

  it('moves along the recorded incoming flow and stands at the target after finishing', () => {
    const first = snapshot([step('a', 1)]);
    const next = snapshot([step('a', 1, 'COMPLETED'), step('b', 2, 'ACTIVE', ['ab'])]);
    const results = play([{ activity: first }, { activity: next }, { activity: next, finish: true }]);
    expect(results[1]?.standingByStage).toEqual({});
    expect(results[1]?.moves[0]).toMatchObject({ caseId: 'case', stageIds: ['first', 'second'], ending: null });
    expect(results[2]?.moves).toEqual([]);
    expect(results[2]?.standingByStage.second?.[0]?.id).toBe('case:2');
  });

  it('settles movement within a normalized stage immediately', () => {
    const results = play([
      { activity: snapshot([step('a', 1)]) },
      { activity: snapshot([step('a', 1, 'COMPLETED'), step('a2', 2, 'ACTIVE', ['aa2'])]) },
    ]);
    expect(results[1]?.moves).toEqual([]);
    expect(results[1]?.standingByStage.first?.[0]?.id).toBe('case:2');
  });

  it('crosses omitted gateways using only the case recorded incoming-flow chain', () => {
    const waiting = [step('a', 1, 'COMPLETED'), step('gateway', 2, 'COMPLETED', ['ag'])];
    const claimed = [...waiting, step('claimed', 3, 'COMPLETED', ['gc'])];
    const results = play([
      { activity: snapshot(waiting) },
      { activity: snapshot(claimed) },
      { activity: snapshot([...claimed, step('b', 4, 'ACTIVE', ['cb'])]) },
    ]);
    expect(results[2]?.moves[0]?.stageIds).toEqual(['first', 'second']);
  });

  it('preserves parallel activity instances, including their pause state', () => {
    const [result] = play([
      {
        activity: snapshot([
          { ...step('a', 1), instanceId: 'one', lifecycle: 'SUSPEND' },
          { ...step('a', 2), instanceId: 'two', lifecycle: 'RESUME' },
        ]),
      },
    ]);
    expect(result?.standingByStage.first?.map(({ id, paused }) => ({ id, paused }))).toEqual([
      { id: 'case:one', paused: true },
      { id: 'case:two', paused: false },
    ]);
  });

  it('drops unknown elements and does not guess a route when incoming flows are unknown', () => {
    const results = play([
      { activity: snapshot([step('unknown', 1)]) },
      { activity: snapshot([step('unknown', 1, 'COMPLETED'), step('b', 2, 'ACTIVE', ['missing'])]) },
    ]);
    expect(results[0]?.standingByStage).toEqual({});
    expect(results[1]?.moves).toEqual([]);
    expect(results[1]?.standingByStage.second?.[0]?.id).toBe('case:2');
  });

  it('discards pending motion on disconnect and reconnects as a standing snapshot', () => {
    const first = snapshot([step('a', 1)]);
    const next = snapshot([step('a', 1, 'COMPLETED'), step('b', 2, 'ACTIVE', ['ab'])]);
    const results = play([
      { activity: first },
      { activity: next },
      { activity: next, live: false },
      { activity: next },
    ]);
    expect(results[1]?.moves).toHaveLength(1);
    expect(results[2]?.moves).toEqual([]);
    expect(results[2]?.standingByStage).toEqual({});
    expect(results[3]?.moves).toEqual([]);
    expect(results[3]?.standingByStage.second?.[0]?.id).toBe('case:2');
  });

  it('retains a terminal fade at the recorded last stage without inventing another stage', () => {
    const results = play([
      { activity: snapshot([step('a', 1)]) },
      { activity: snapshot([step('a', 1, 'COMPLETED')], 'COMPLETED') },
    ]);
    expect(results[1]?.moves[0]).toMatchObject({ stageIds: ['first'], ending: 'completed' });
    expect(results[1]?.standingByStage).toEqual({});
  });
});
