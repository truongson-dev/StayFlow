import { describe, expect, it } from 'vitest';
import { layoutBranch } from './branch-layout';

describe('ELK branch layout', () => {
  it('keeps a fork and shared merge connected left to right with separate branch rows', async () => {
    const graph = await layoutBranch({
      nodes: ['start', 'fork', 'upper', 'lower', 'merge', 'finish'].map((id) => ({ id })),
      edges: [
        ['start', 'fork'],
        ['fork', 'upper'],
        ['fork', 'lower'],
        ['upper', 'merge'],
        ['lower', 'merge'],
        ['merge', 'finish'],
      ].map(([source, target], index) => ({
        id: `edge-${index}`,
        source: source!,
        target: target!,
        label: index === 1 ? 'Hai việc cùng lúc' : undefined,
      })),
    });
    const nodes = new Map(graph.children!.map((node) => [node.id, node]));
    expect(nodes.get('upper')!.y).not.toBe(nodes.get('lower')!.y);
    for (const [source, target] of [
      ['start', 'fork'],
      ['fork', 'upper'],
      ['fork', 'lower'],
      ['upper', 'merge'],
      ['lower', 'merge'],
      ['merge', 'finish'],
    ]) {
      expect(nodes.get(source!)!.x!).toBeLessThan(nodes.get(target!)!.x!);
    }
    expect(graph.edges).toHaveLength(6);
    expect(graph.edges!.every((edge) => edge.sections?.length === 1)).toBe(true);
    expect(
      graph
        .edges!.flatMap((edge) => edge.sections ?? [])
        .every((section) => Number.isFinite(section.startPoint.x) && Number.isFinite(section.endPoint.y)),
    ).toBe(true);
  });
  it('rejects dangling graph edges instead of painting an invented path', async () => {
    await expect(
      layoutBranch({ nodes: [{ id: 'only' }], edges: [{ id: 'bad', source: 'only', target: 'missing' }] }),
    ).rejects.toThrow('Invalid branch graph');
  });
});
