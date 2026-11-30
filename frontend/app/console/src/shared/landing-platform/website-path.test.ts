import { describe, expect, it } from 'vitest';
import { websitePath } from './website-path';

describe('website routes and public assets under a deployment prefix', () => {
  it.each(['/dung-thu', '/privacy-policy', '/team/reception-02.jpg', '/brochure/downloads/stayflow-brochure-vi.pdf'])(
    'prefixes %s',
    (path) => {
      expect(websitePath(path, '/landing-page/')).toBe(`/landing-page${path}`);
    },
  );
  it('keeps the home trailing slash and section hash', () => {
    expect(websitePath('/', '/landing-page/')).toBe('/landing-page/');
    expect(websitePath('/#ung-dung', '/landing-page/')).toBe('/landing-page/#ung-dung');
  });
  it('preserves development root URLs', () => {
    expect(websitePath('/dung-thu', '/')).toBe('/dung-thu');
  });
});
