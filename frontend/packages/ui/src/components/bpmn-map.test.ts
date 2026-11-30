import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BpmnMap, UIProvider } from '../index';
import {
  bpmnFitMinScale,
  bpmnMoveFrames,
  buildBpmnScene,
  outsideLabelBox,
  wrapBpmnLabel,
  type BpmnScenePalette,
} from '../lib/bpmn-scene';

const palette: BpmnScenePalette = {
  surface: 'surface',
  border: 'border',
  text: 'text',
  muted: 'muted',
  primary: 'primary',
  onPrimary: 'on-primary',
  onTone: 'on-tone',
  tokens: ['hue-0', 'hue-1'],
  tones: {
    danger: { fill: 'danger-fill', stroke: 'danger' },
    alert: { fill: 'alert-fill', stroke: 'alert' },
    warning: { fill: 'warning-fill', stroke: 'warning' },
    success: { fill: 'success-fill', stroke: 'success' },
  },
};
const node = (id: string, type: string, x: number, width = 100, height = 80, name: string | null = id) => ({
  id,
  type,
  name,
  eventDefinition: null,
  bounds: { x, y: 100, width, height },
  labelBounds: null,
});
const nodes = [
  node('Task', 'userTask', 200),
  node('Lane', 'lane', 100, 600, 200),
  node('Start', 'startEvent', 140, 36, 36),
  node('Gate', 'exclusiveGateway', 400, 50, 50),
];
const edges = [
  {
    id: 'Flow',
    name: null,
    waypoints: [
      { x: 176, y: 118 },
      { x: 200, y: 118 },
    ],
    labelBounds: null,
  },
];

describe('BPMN scene', () => {
  it('paints lanes below flows and activities, and frames every drawn coordinate', () => {
    const scene = buildBpmnScene({ nodes, edges, palette });
    expect(scene.ops.map((op) => op.key).filter((key) => !key.includes(':'))).toEqual([
      'Lane',
      'Flow',
      'Task',
      'Start',
      'Gate',
    ]);
    expect(scene.viewBox).toBe('84 84 632 232');
    expect(scene.ops.find((op) => op.key === 'Lane')?.targetId).toBeUndefined();
    expect(scene.ops.find((op) => op.key === 'Flow:head')).toMatchObject({
      tag: 'path',
      d: 'M200 118L191 122L191 114Z',
    });
    expect(scene.ops.find((op) => op.key === 'Gate:mark')).toMatchObject({ text: '×', targetId: 'Gate' });
  });
  it('applies heat, selection and positive counts only to the elements named', () => {
    const scene = buildBpmnScene({
      nodes,
      edges,
      palette,
      tones: { Task: 'danger', Flow: 'warning' },
      counts: { Task: 120, Gate: 0 },
      selectedId: 'Task',
    });
    expect(scene.ops.find((op) => op.key === 'Task')).toMatchObject({
      fill: 'danger-fill',
      stroke: 'primary',
      strokeWidth: 3,
    });
    expect(scene.ops.find((op) => op.key === 'Task:label:0')).toMatchObject({ fill: 'on-tone' });
    expect(scene.ops.find((op) => op.key === 'Flow')).toMatchObject({ stroke: 'warning' });
    expect(scene.ops.find((op) => op.key === 'Task:count-text')).toMatchObject({ text: '99+' });
    expect(scene.ops.some((op) => op.key === 'Gate:count')).toBe(false);
    expect(scene.ops.find((op) => op.key === 'Start')).toMatchObject({ fill: 'surface', stroke: 'text' });
  });
  it('stands tokens on the top edge in their case color, folds the overflow and drops the count badge there', () => {
    const tokens = {
      Task: Array.from({ length: 7 }, (_, index) => ({ id: `case-${index}`, hue: index })),
      Start: [{ id: 'solo', hue: 13 }],
    };
    const scene = buildBpmnScene({ nodes, edges, palette, tokens, counts: { Task: 7, Gate: 2 } });
    const dots = scene.ops.filter((op) => op.key.startsWith('Task:token:case-'));
    expect(dots).toHaveLength(5);
    expect(dots[0]).toMatchObject({ tag: 'circle', cy: 100, fill: 'hue-0', targetId: 'Task' });
    expect(dots[1]).toMatchObject({ fill: 'hue-1' });
    expect(scene.ops.find((op) => op.key === 'Task:token-more-text')).toMatchObject({ text: '+2' });
    expect(scene.ops.find((op) => op.key === 'Start:token:solo')).toMatchObject({ cx: 158, fill: 'hue-1' });
    expect(scene.ops.some((op) => op.key === 'Task:count')).toBe(false);
    expect(scene.ops.some((op) => op.key === 'Gate:count')).toBe(true);
  });
  it('spreads travel time by distance so a token keeps one speed', () => {
    expect(
      bpmnMoveFrames([
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 10 },
      ]).map((frame) => frame.offset),
    ).toEqual([0, 0.75, 1]);
    expect(
      bpmnMoveFrames([
        { x: 5, y: 5 },
        { x: 5, y: 5 },
      ]).map((frame) => frame.offset),
    ).toEqual([0, 1]);
    expect(bpmnMoveFrames([{ x: 5, y: 5 }])).toEqual([{ x: 5, y: 5, offset: 0 }]);
  });
  it('lets an outside label grow below its anchor instead of cutting it (R6-web-15)', () => {
    const anchor = { x: 100, y: 200, width: 60, height: 14 };
    const box = outsideLabelBox('Khách chọn ghi âm giọng nói', anchor);
    expect(box.width).toBe(120);
    expect(box.x + box.width / 2).toBe(130);
    expect(box.y).toBe(200);
    expect(box.height).toBeGreaterThanOrEqual(28);
    expect(wrapBpmnLabel('Khách chọn ghi âm giọng nói', box.width, box.height).join(' ')).toBe(
      'Khách chọn ghi âm giọng nói',
    );
  });

  it('keeps labels inside their box and survives an empty diagram', () => {
    expect(wrapBpmnLabel('Tiếp nhận và xử lý yêu cầu của khách lưu trú', 88, 28)).toHaveLength(2);
    expect(wrapBpmnLabel('Tiếp nhận và xử lý yêu cầu của khách lưu trú', 88, 28)[1]?.endsWith('…')).toBe(true);
    expect(wrapBpmnLabel('Ngắn', 88, 72)).toEqual(['Ngắn']);
    expect(buildBpmnScene({ nodes: [], edges: [], palette })).toEqual({
      viewBox: '0 0 0 0',
      width: 0,
      height: 0,
      ops: [],
    });
  });
});

describe('BpmnMap', () => {
  it('fits the box but never below readable labels, scrolling sideways instead (R7-15)', () => {
    const markup = renderToStaticMarkup(
      createElement(
        UIProvider,
        { theme: 'light' },
        createElement(BpmnMap, { nodes, edges, label: 'Quy trình', scale: 'fit' }),
      ),
    );
    expect(11 * bpmnFitMinScale).toBeGreaterThanOrEqual(9);
    expect(markup).toContain(`min-width:${Math.round(632 * bpmnFitMinScale)}px`);
    expect(markup).toContain('max-width:632px');
    expect(markup).toContain('overflow-x:auto');
  });

  it('renders an accessible scaled SVG under both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      const markup = renderToStaticMarkup(
        createElement(
          UIProvider,
          { theme },
          createElement(BpmnMap, {
            nodes,
            edges,
            label: 'Quy trình',
            scale: 0.5,
            counts: { Task: 4 },
            tokens: { Gate: [{ id: 'standing', hue: 2 }] },
            moves: [
              {
                id: 'flying',
                hue: 1,
                points: [
                  { x: 176, y: 118 },
                  { x: 200, y: 118 },
                ],
                hops: 1,
                ending: null,
              },
            ],
          }),
        ),
      );
      expect(markup).toContain('aria-label="Quy trình"');
      expect(markup).toContain('width="316"');
      expect(markup).toContain('>Task</text>');
      expect(markup).toContain('>4</text>');
      expect(markup).toContain('translate(176px, 118px)');
      expect(markup).toContain('fill="#d97706"');
      expect(markup).not.toContain('undefined');
    }
  });
});
