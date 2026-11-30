import { expect, it } from 'vitest';
import { queriesLoaded } from './query-loaded';

it('counts a failed read as loaded only while its earlier data is still there', () => {
  expect(queriesLoaded([])).toBe(true);
  expect(queriesLoaded([{ isError: false, data: undefined }])).toBe(true);
  expect(queriesLoaded([{ isError: true, data: [] }])).toBe(true);
  expect(
    queriesLoaded([
      { isError: true, data: { code: '101' } },
      { isError: true, data: undefined },
    ]),
  ).toBe(false);
});
