import { describe, expect, it } from 'vitest';
import type { ProcessMap } from '@repo/entities/process-map';
import { processFlow } from './process-flow';
import { processPhases } from './process-phase';
import { processStageFlow, type ProcessStageBlock } from './process-branch';

type Node = ProcessMap['nodes'][number];
const node = (id: string, type: string, name: string, x: number, y = 0): Node => ({
  id,
  type,
  name,
  eventDefinition: null,
  bounds: { x, y, width: 100, height: 80 },
  labelBounds: null,
});
const flow = (id: string, sourceId: string, targetId: string, name: string | null = null) => ({
  id,
  sourceId,
  targetId,
  name,
  waypoints: [],
  labelBounds: null,
});
/** The blocks as plain data: a step, a run of other clusters' steps, or a choice with the blocks of each way. */
const read = (blocks: readonly ProcessStageBlock[]): unknown[] =>
  blocks.map((block) => {
    switch (block.kind) {
      case 'step':
        return `step ${block.node.id}`;
      case 'other':
        return `other ${block.count}@${block.phase?.number ?? '?'}`;
      case 'split':
        return { split: block.question, ways: block.ways.map((way) => ({ way: way.label, blocks: read(way.blocks) })) };
    }
  });

/** A checkout in three clusters: taking it on and dispatching, checking the room and paying, handing over and closing. */
const checkout = {
  nodes: [
    node('s', 'startEvent', '', 0),
    node('ask', 'userTask', 'Khách yêu cầu checkout', 100),
    node('call', 'serviceTask', 'Broadcast tới ban buồng phòng', 200),
    node('wait', 'eventBasedGateway', 'Chờ người nhận', 300),
    node('late', 'intermediateCatchEvent', 'Đến hạn nhắc việc', 400, 200),
    node('remind', 'serviceTask', 'Phát thông báo tới ban buồng phòng', 500, 200),
    node('taken', 'exclusiveGateway', '', 600),
    node('room', 'userTask', 'Tiến hành kiểm tra phòng', 700),
    node('part', 'exclusiveGateway', 'Trả riêng một phòng?', 800),
    node('bill', 'userTask', 'In hóa đơn và xác nhận với khách', 900),
    node('key', 'manualTask', 'Trả thẻ phòng', 1000),
    node('met', 'exclusiveGateway', '', 1100),
    node('done', 'userTask', 'Hoàn tất checkout', 1200),
    node('e', 'endEvent', '', 1300),
  ],
  edges: [
    flow('1', 's', 'ask'),
    flow('2', 'ask', 'call'),
    flow('3', 'call', 'wait'),
    flow('4', 'wait', 'taken', 'Có người nhận'),
    flow('5', 'wait', 'late'),
    flow('6', 'late', 'remind'),
    flow('7', 'remind', 'taken'),
    flow('8', 'taken', 'room'),
    flow('9', 'room', 'part'),
    flow('10', 'part', 'bill', 'Cả booking'),
    flow('11', 'part', 'met', 'Trả riêng'),
    flow('12', 'bill', 'key'),
    flow('13', 'key', 'met'),
    flow('14', 'met', 'done'),
    flow('15', 'done', 'e'),
  ],
};
const stage = (map: Pick<ProcessMap, 'nodes' | 'edges'>, number: number) => {
  const phases = processPhases(map);
  return processStageFlow(processFlow(map), phases, phases[number - 1]?.id ?? '');
};

describe('process stage flow', () => {
  it('keeps a choice whole with every way and names the clusters around the stage', () => {
    expect(processPhases(checkout).map((phase) => phase.title.map((part) => part.key))).toEqual([
      ['Tiếp nhận', 'Phân công'],
      ['Kiểm tra phòng', 'Thanh toán'],
      ['Bàn giao', 'Hoàn tất'],
    ]);
    const first = stage(checkout, 1);
    expect([first.from, first.to?.number]).toEqual([null, 2]);
    expect(read(first.blocks)).toEqual([
      'step ask',
      'step call',
      {
        split: 'Chờ người nhận',
        ways: [
          { way: 'Có người nhận', blocks: [] },
          { way: 'Đến hạn nhắc việc', blocks: ['step remind'] },
        ],
      },
    ]);
  });

  it('shrinks steps of other clusters on a way to one block and leaves those around the stage out', () => {
    const second = stage(checkout, 2);
    expect([second.from?.number, second.to?.number]).toEqual([1, 3]);
    expect(read(second.blocks)).toEqual([
      'step room',
      {
        split: 'Trả riêng một phòng?',
        ways: [
          { way: 'Cả booking', blocks: ['step bill', 'other 1@3'] },
          { way: 'Trả riêng', blocks: [] },
        ],
      },
    ]);
    const third = stage(checkout, 3);
    expect([third.from?.number, third.to]).toEqual([2, null]);
    expect(read(third.blocks)).toEqual([
      {
        split: 'Trả riêng một phòng?',
        ways: [
          { way: 'Cả booking', blocks: ['other 1@2', 'step key'] },
          { way: 'Trả riêng', blocks: [] },
        ],
      },
      'step done',
    ]);
  });

  it('has no blocks for a cluster it does not know', () => {
    expect(stage(checkout, 9)).toEqual({ from: null, to: null, blocks: [] });
  });
});
