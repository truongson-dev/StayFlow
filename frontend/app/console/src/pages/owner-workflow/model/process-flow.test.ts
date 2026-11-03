import { describe, expect, it } from 'vitest';
import type { ProcessMap } from '@repo/entities/process-map';
import { processFlow, processStepNeighbours, type ProcessFlowBlock } from './process-flow';

type Node = ProcessMap['nodes'][number];
const node = (id: string, type: string, name: string, x: number, y = 0, width = 100, height = 80): Node => ({
  id,
  type,
  name,
  eventDefinition: null,
  bounds: { x, y, width, height },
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
/** The blocks as plain data: a step by its id, a split as its question and its ways' labels, steps and endings. */
const read = (blocks: readonly ProcessFlowBlock[]): unknown[] =>
  blocks.map((block) =>
    block.kind === 'step'
      ? block.node.id
      : {
          question: block.question,
          ways: block.ways.map((way) => [
            way.label,
            read(way.blocks),
            way.ending.kind === 'jump' ? `→${way.ending.node.id}` : way.ending.kind,
          ]),
        },
  );

describe('process flow', () => {
  it('sets the ways of a choice side by side until they meet, walking through gateways and events', () => {
    const map = {
      nodes: [
        node('guest', 'lane', 'Khách lưu trú', 0, 0, 1000, 200),
        node('desk', 'lane', 'Lễ tân', 0, 200, 1000, 200),
        node('s', 'startEvent', '', -100, 250),
        node('who', 'exclusiveGateway', 'Ai khởi tạo?', 0, 250),
        node('ask', 'userTask', 'Khách yêu cầu checkout', 100, 50),
        node('start', 'userTask', 'Lễ tân khởi tạo checkout', 100, 250),
        node('merge', 'exclusiveGateway', '', 200, 250),
        node('bill', 'userTask', 'Thanh toán số dư', 300, 250),
        node('e', 'endEvent', '', 400, 250),
      ],
      edges: [
        flow('1', 's', 'who'),
        flow('2', 'who', 'ask', 'Khách'),
        flow('3', 'who', 'start', 'Lễ tân'),
        flow('4', 'ask', 'merge'),
        flow('5', 'start', 'merge'),
        flow('6', 'merge', 'bill'),
        flow('7', 'bill', 'e'),
      ],
    };
    const result = processFlow(map);
    expect(result.lanes.map((lane) => lane.name)).toEqual(['Khách lưu trú', 'Lễ tân']);
    expect(read(result.blocks)).toEqual([
      {
        question: 'Ai khởi tạo?',
        ways: [
          ['Khách', ['ask'], 'join'],
          ['Lễ tân', ['start'], 'join'],
        ],
      },
      'bill',
    ]);
    expect(result.blocks.at(-1)).toMatchObject({ kind: 'step', lane: 1 });
    expect(result.blocks[0]).toMatchObject({ kind: 'split', choice: 'one' });
  });

  it('tells a skipped way, a loop back and a way that jumps past the meeting point', () => {
    const map = {
      nodes: [
        node('s', 'startEvent', '', 0),
        node('fill', 'userTask', 'Khai báo thông tin', 100),
        node('again', 'exclusiveGateway', '', 200),
        node('more', 'exclusiveGateway', 'Thêm người?', 300),
        node('add', 'userTask', 'Thêm người đi cùng', 400, 100),
        node('check', 'exclusiveGateway', 'Cần kiểm tra phòng?', 500),
        node('wait', 'eventBasedGateway', 'Chờ người nhận', 600),
        node('took', 'intermediateCatchEvent', 'Có người nhận', 700),
        node('late', 'intermediateCatchEvent', 'Quá hạn', 700, 100),
        node('desk', 'userTask', 'Lễ tân chỉ định người', 800, 100),
        node('self', 'exclusiveGateway', 'Tự xác nhận?', 850, 100),
        node('room', 'userTask', 'Kiểm tra phòng', 900),
        node('done', 'exclusiveGateway', '', 1000),
        node('bill', 'userTask', 'Tổng hợp chi phí', 1100),
        node('e', 'endEvent', '', 1200),
      ],
      edges: [
        flow('1', 's', 'fill'),
        flow('2', 'fill', 'again'),
        flow('3', 'again', 'more'),
        flow('4', 'more', 'add', 'Có'),
        flow('5', 'add', 'again'),
        flow('6', 'more', 'check', 'Không'),
        flow('7', 'check', 'wait', 'Có'),
        flow('8', 'check', 'done', 'Không'),
        flow('9', 'wait', 'took'),
        flow('10', 'wait', 'late'),
        flow('11', 'took', 'room'),
        flow('12', 'late', 'desk'),
        flow('13', 'desk', 'self'),
        flow('17', 'self', 'room', 'Không'),
        flow('18', 'self', 'done', 'Có'),
        flow('14', 'room', 'done'),
        flow('15', 'done', 'bill'),
        flow('16', 'bill', 'e'),
      ],
    };
    const blocks = processFlow(map).blocks;
    expect(blocks[2]?.kind === 'split' && blocks[2].ways[0]?.blocks[0]).toMatchObject({ choice: 'first' });
    expect(read(blocks)).toEqual([
      'fill',
      {
        question: 'Thêm người?',
        ways: [
          ['Có', ['add'], 'back'],
          ['Không', [], 'join'],
        ],
      },
      {
        question: 'Cần kiểm tra phòng?',
        ways: [
          [
            'Có',
            [
              {
                question: 'Chờ người nhận',
                ways: [
                  ['Có người nhận', [], 'join'],
                  [
                    'Quá hạn',
                    [
                      'desk',
                      {
                        question: 'Tự xác nhận?',
                        ways: [
                          ['Không', [], 'join'],
                          ['Có', [], '→bill'],
                        ],
                      },
                    ],
                    'join',
                  ],
                ],
              },
              'room',
            ],
            'join',
          ],
          ['Không', [], 'join'],
        ],
      },
      'bill',
    ]);
  });

  it('draws every step once, adding one no start reaches at the end', () => {
    const map = {
      nodes: [
        node('s', 'startEvent', '', 0),
        node('a', 'userTask', 'Kiểm tra phòng', 100),
        node('e', 'endEvent', '', 200),
        node('lost', 'userTask', 'Bước rời', 300, 200),
      ],
      edges: [flow('1', 's', 'a'), flow('2', 'a', 'e')],
    };
    expect(read(processFlow(map).blocks)).toEqual(['a', 'lost']);
  });

  it('finds the steps just before and after each one, through gateways', () => {
    const nodes = [
      node('s', 'startEvent', '', 0),
      node('a', 'userTask', 'Kiểm tra phòng', 100),
      node('g', 'exclusiveGateway', '', 200),
      node('b', 'userTask', 'Thu thêm phí', 300, 100),
      node('c', 'userTask', 'Hoàn tất', 400),
      node('e', 'endEvent', '', 500),
    ];
    const edges = [
      flow('1', 's', 'a'),
      flow('2', 'a', 'g'),
      flow('3', 'g', 'b'),
      flow('4', 'b', 'c'),
      flow('5', 'g', 'c'),
      flow('6', 'c', 'e'),
    ];
    const around = processStepNeighbours({ nodes, edges });
    expect(around.get('a')).toEqual({ before: [], after: ['b', 'c'] });
    expect(around.get('c')).toEqual({ before: ['b', 'a'], after: [] });
  });
});
