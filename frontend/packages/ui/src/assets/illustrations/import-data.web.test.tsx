import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ImportDataIllustration, type ImportDataScene } from './import-data.web';

const scenes: readonly ImportDataScene[] = [
  'fill',
  'transfer',
  'template',
  'upload',
  'reading',
  'importing',
  'done',
  'attention',
];

describe('ImportDataIllustration', () => {
  it.each(scenes)(
    'draws the %s scene as decoration that holds still for people who ask for reduced motion',
    (scene) => {
      const markup = renderToStaticMarkup(createElement(ImportDataIllustration, { scene }));
      expect(markup).toContain('aria-hidden="true"');
      expect(markup).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*animation: none/);
    },
  );

  it('draws every scene differently and the card size smaller than the large one', () => {
    const drawn = scenes.map((scene) => renderToStaticMarkup(createElement(ImportDataIllustration, { scene })));
    expect(new Set(drawn).size).toBe(scenes.length);
    expect(renderToStaticMarkup(createElement(ImportDataIllustration, { scene: 'fill', size: 'card' }))).toContain(
      'max-width:190px',
    );
    expect(drawn[0]).toContain('max-width:230px');
  });
});
