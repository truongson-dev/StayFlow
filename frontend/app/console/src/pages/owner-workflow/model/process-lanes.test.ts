import { describe, expect, it } from 'vitest';
import type { ProcessMap } from '@repo/entities/process-map';
import { processLanes } from './process-lanes';

type Node = ProcessMap['nodes'][number];
const node = (id: string, type: string, x: number, y: number, width = 100, height = 80): Node => ({
  id,
  type,
  name: id,
  eventDefinition: null,
  bounds: { x, y, width, height },
  labelBounds: null,
});

describe('process lanes', () => {
  const map = {
    nodes: [
      node('front', 'lane', 0, 0, 1000, 200),
      node('house', 'lane', 0, 200, 1000, 200),
      node('start', 'startEvent', 20, 60, 36, 36),
      node('greet', 'userTask', 100, 60),
      node('clean', 'userTask', 150, 260),
      node('key', 'serviceTask', 400, 60),
      node('loose', 'task', 100, 600),
    ],
  };
  it('puts each work step in the lane that contains it, leaving events out', () => {
    const lanes = processLanes(map).lanes;
    expect(lanes.map((lane) => [lane.id, lane.steps.map((step) => step.node.id)])).toEqual([
      ['front', ['greet', 'key']],
      ['house', ['clean']],
      [null, ['loose']],
    ]);
  });
  it('lines overlapping steps of different lanes up in one column and keeps drawing order', () => {
    const { lanes, columns } = processLanes(map);
    const columnOf = Object.fromEntries(lanes.flatMap((lane) => lane.steps.map((step) => [step.node.id, step.column])));
    expect(columnOf.greet).toBe(columnOf.clean);
    expect(columnOf.key).toBeGreaterThan(columnOf.greet!);
    expect(columns).toBe(2);
  });
  it('never puts two steps of one lane in the same column', () => {
    const { lanes } = processLanes({ nodes: [node('a', 'task', 0, 0), node('b', 'task', 50, 100)] });
    expect(lanes[0]!.steps.map((step) => step.column)).toEqual([0, 1]);
  });
});
