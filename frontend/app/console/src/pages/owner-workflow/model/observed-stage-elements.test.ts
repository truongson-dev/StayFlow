import { describe, expect, it } from 'vitest';
import { processMapSchema, type ProcessActivity, type ProcessCaseStep } from '@repo/entities/process-map';
import { observedStageElements } from './observed-stage-elements';

const map = processMapSchema.parse({
  processId: 'guest-service',
  processVersion: 1,
  name: 'Guest service',
  analysisEnabled: true,
  detection: null,
  nodes: [
    ['broadcast', 'serviceTask'],
    ['other', 'userTask'],
    ['wait', 'eventBasedGateway'],
    ['claimed', 'intermediateCatchEvent'],
    ['unmapped-work', 'userTask'],
  ].map(([id, type]) => ({
    id,
    type,
    name: id,
    eventDefinition: null,
    bounds: { x: 0, y: 0, width: 1, height: 1 },
    labelBounds: null,
  })),
  edges: [
    ['broadcast-wait', 'broadcast', 'wait'],
    ['other-wait', 'other', 'wait'],
    ['wait-claimed', 'wait', 'claimed'],
    ['work-wait', 'unmapped-work', 'wait'],
  ].map(([id, sourceId, targetId]) => ({ id, sourceId, targetId, name: null, waypoints: [], labelBounds: null })),
});
const stages = [
  { id: 'dispatch', elementIds: ['broadcast'] },
  { id: 'service', elementIds: ['other'] },
];
const step = (
  elementId: string,
  sequence: number,
  incomingFlowIds: string[] = [],
  status = 'COMPLETED',
): ProcessCaseStep => ({
  elementId,
  sequence,
  incomingFlowIds,
  status,
  enteredAt: '2026-10-27T00:00:00Z',
});
const activity = (...cases: { steps: ProcessCaseStep[]; status?: string }[]): ProcessActivity => ({
  activeTokens: {},
  cases: cases.map(({ steps, status = 'RUNNING' }, index) => ({
    caseId: `case-${index}`,
    status,
    lastSequence: Math.max(...steps.map((item) => item.sequence)),
    steps,
  })),
});

describe('observed transit element stages', () => {
  it('preserves explicit task stages without activity and leaves unseen nodes unknown', () => {
    expect([...observedStageElements(map, undefined, stages)]).toEqual([
      ['broadcast', 'dispatch'],
      ['other', 'service'],
    ]);
  });

  it('maps an actual waiting gateway and an event through their recorded earlier steps', () => {
    const waiting = [step('broadcast', 1), step('wait', 2, ['broadcast-wait'], 'ACTIVE')];
    const claimed = [
      step('broadcast', 1),
      step('wait', 2, ['broadcast-wait']),
      step('claimed', 3, ['wait-claimed'], 'RUNNING'),
    ];
    const result = observedStageElements(
      map,
      activity({ steps: waiting }, { steps: claimed, status: 'ACTIVE' }),
      stages,
    );
    expect(result.get('wait')).toBe('dispatch');
    expect(result.get('claimed')).toBe('dispatch');
  });

  it('does not map a shared gateway when observed cases establish different stages', () => {
    const result = observedStageElements(
      map,
      activity(
        { steps: [step('broadcast', 1), step('wait', 2, ['broadcast-wait'], 'ACTIVE')] },
        { steps: [step('other', 1), step('wait', 2, ['other-wait'], 'ACTIVE')] },
      ),
      stages,
    );
    expect(result.has('wait')).toBe(false);
  });

  it('requires recorded source steps and every branch of a join', () => {
    for (const steps of [
      [step('wait', 2, ['broadcast-wait'], 'ACTIVE')],
      [step('broadcast', 1), step('wait', 2, ['broadcast-wait', 'missing'], 'ACTIVE')],
      [step('broadcast', 1), step('other', 2), step('wait', 3, ['broadcast-wait', 'other-wait'], 'ACTIVE')],
    ])
      expect(observedStageElements(map, activity({ steps }), stages).has('wait')).toBe(false);
  });

  it('keeps missing evidence unknown even when another instance has a known origin', () => {
    const result = observedStageElements(
      map,
      activity(
        { steps: [step('broadcast', 1), step('wait', 2, ['broadcast-wait'], 'ACTIVE')] },
        { steps: [step('wait', 2, ['broadcast-wait'], 'ACTIVE')] },
      ),
      stages,
    );
    expect(result.has('wait')).toBe(false);
  });

  it('does not move unmapped work tasks or terminal cases into a guessed stage', () => {
    const result = observedStageElements(
      map,
      activity(
        { steps: [step('broadcast', 1), step('unmapped-work', 2, [], 'ACTIVE')] },
        { steps: [step('broadcast', 1), step('wait', 2, ['broadcast-wait'], 'ACTIVE')], status: 'COMPLETED' },
      ),
      stages,
    );
    expect(result.has('unmapped-work')).toBe(false);
    expect(result.has('wait')).toBe(false);
  });
});
