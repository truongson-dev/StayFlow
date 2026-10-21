import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Building2 } from '../icons';
import { UIProvider } from '../provider';
import { ChoiceTile, ChoiceTileGroup } from './choice-tile';

let tileCount = 0;
const tile = (props: Partial<Parameters<typeof ChoiceTile>[0]> = {}) =>
  createElement(ChoiceTile, {
    key: `tile-${tileCount++}`,
    icon: Building2,
    title: 'Chủ khách sạn',
    onPress: () => undefined,
    ...props,
  });
const render = (...children: ReturnType<typeof tile>[]) =>
  renderToStaticMarkup(createElement(UIProvider, null, createElement(ChoiceTileGroup, { label: 'Vai trò', children })));

describe('choice tile', () => {
  it('is a named action that never submits an enclosing form and is described by its text', () => {
    const markup = render(tile({ id: 'first', description: 'Lampham Luxury hotel' }));
    const button = markup.match(/<button[^>]*>/)?.[0] ?? '';
    expect(button).toContain('type="button"');
    expect(button).toContain('id="first"');
    expect(button).toContain('aria-label="Chủ khách sạn"');
    const described = button.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(described).toBeTruthy();
    expect(markup).toContain(`id="${described}"`);
    expect(markup).toContain('Lampham Luxury hotel');
  });

  it('is not described when it has no description', () => {
    expect(render(tile())).not.toContain('aria-describedby');
  });

  it('keeps a disabled tile in place for the caller to explain', () => {
    expect(render(tile({ disabled: true })).match(/<button[^>]*>/)?.[0]).toMatch(/disabled|aria-disabled="true"/);
  });

  it('groups the tiles under one label and keeps an unfinished row at the column width', () => {
    const markup = render(tile({ title: 'A' }), tile({ title: 'B' }), tile({ title: 'C' }));
    expect(markup).toContain('role="group"');
    expect(markup).toContain('aria-label="Vai trò"');
    expect(markup.match(/<button/g)).toHaveLength(3);
    // Two columns: the third tile sits in a second row beside one empty, hidden column.
    expect(markup.match(/data-choice-spare/g)).toHaveLength(1);
    expect(render(tile(), tile())).not.toContain('data-choice-spare');
  });
});
