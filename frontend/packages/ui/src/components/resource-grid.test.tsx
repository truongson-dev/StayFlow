import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UIProvider } from '../provider';
import { ResourceGrid, type ResourceGridProps } from './resource-grid.web';

const render = (props: ResourceGridProps) =>
  renderToStaticMarkup(createElement(UIProvider, null, createElement(ResourceGrid, props)));
const items = [
  { id: 'one', title: '101', label: 'Room 101, occupied', onPress: () => undefined },
  { id: 'two', title: '102', label: 'Room 102, unavailable' },
  { id: 'three', title: '103', label: 'Room 103, vacant' },
];

describe('ResourceGrid presentation contract', () => {
  it('filters reading fields in the existing small card while retaining its identity and shared period', () => {
    const html = render({
      label: 'Rooms',
      cardSize: 'small',
      cardFields: ['subtitle', 'status', 'period'],
      items: [
        {
          ...items[0]!,
          subtitle: 'Deluxe',
          leading: 'Decorative icon',
          status: { label: 'Occupied', tone: 'info' },
          content: 'Guest name',
          footer: 'Extra detail',
          actions: createElement('button', null, 'Management action'),
          period: { start: '22/10', end: '25/10', description: '14:00 22/10/2026 → 12:00 25/10/2026' },
        },
      ],
    });
    expect(html).toContain('data-card-size="small"');
    expect(html).toContain('101');
    expect(html).toContain('Deluxe');
    expect(html).toContain('Occupied');
    expect(html).toContain('22/10 → 25/10');
    expect(html).toContain('title="14:00 22/10/2026 → 12:00 25/10/2026"');
    expect(html).not.toMatch(/Guest name|Decorative icon|Extra detail|Management action/);
    expect(html.indexOf('Occupied')).toBeLessThan(html.indexOf('Deluxe'));
  });

  it('keeps the normal card complete by default and shares period presentation with its caller footer', () => {
    const html = render({
      label: 'Rooms',
      items: [{ ...items[0]!, content: 'Guest name', footer: 'Due today', period: { start: '22/10', end: '25/10' } }],
    });
    expect(html).toContain('data-card-size="normal"');
    expect(html).toContain('Guest name');
    expect(html).toContain('22/10 → 25/10');
    expect(html).toContain('Due today');
  });

  it('uses native openers and leaves readable resources static, with independent actions outside the opener', () => {
    const html = render({
      label: 'Rooms',
      items: [{ ...items[0]!, current: true, actions: createElement('button', null, 'Inspect') }, items[1]!],
    });
    expect(html).toContain('aria-label="Rooms"');
    expect(html).toMatch(/<button[^>]+aria-label="Room 101, occupied"[^>]+aria-current="true"/);
    expect(html).toMatch(/<article[^>]+aria-label="Room 102, unavailable"/);
    expect(html).toMatch(/<\/button><div[^>]*><button>Inspect<\/button><\/div><\/li>/);
    expect(html).not.toContain('aria-pressed');
    expect(html).not.toContain('role="grid"');
  });

  it('renders every resource once across stale memberships and keeps resources without a group visible', () => {
    const html = render({
      label: 'Rooms',
      items,
      groups: [
        { id: 'floor1', label: 'Floor 1', itemIds: ['one', 'one', 'missing'] },
        { id: 'floor2', label: 'Floor 2', itemIds: ['one', 'two'] },
      ],
    });
    for (const item of items) expect(html.match(new RegExp(`aria-label="${item.label}"`, 'g'))).toHaveLength(1);
    expect(html).toContain('Floor 1');
    expect(html).toContain('Floor 2');
    expect(html).not.toContain('aria-expanded');
  });

  it('collapses only controllable groups and preserves a complete accessible disclosure relationship', () => {
    const props = {
      label: 'Rooms',
      items,
      groups: [{ id: 'floor', label: 'Floor 1', itemIds: ['one'], collapsed: true }],
    };
    const html = render({ ...props, onGroupToggle: () => undefined });
    const target = /aria-controls="([^"]+)"/.exec(html)?.[1];
    expect(target).toBeTruthy();
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(new RegExp(`<ul id="${target}"[^>]*hidden=""`));
    expect(render(props)).not.toContain('hidden=""');
  });

  it('bounds only an explicitly sized canvas and announces an empty collection', () => {
    const html = render({ label: 'Rooms', items, density: 'compact', viewportHeight: '100%' });
    expect(html).toContain('data-density="compact"');
    expect(html).toContain('data-bounded=""');
    expect(html).toContain('height:100%');
    expect(render({ label: 'Rooms', items })).not.toContain('data-bounded');
    expect(render({ label: 'Rooms', items })).not.toContain('data-narrow-density');
    expect(render({ label: 'Rooms', items: [], empty: 'No visible rooms' })).toMatch(/role="status">No visible rooms/);
  });
});
