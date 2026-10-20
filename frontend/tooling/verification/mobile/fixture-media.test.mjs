import { expect, it } from 'vitest';
import { ownedFixturePhotos } from './fixture-media.mjs';

const digest = 'a'.repeat(64);
it('recognizes only matching fixture copies, including Android duplicate names', () => {
  expect(
    ownedFixturePhotos(`${digest}  /sdcard/Pictures/icon.png\n${digest}  /sdcard/Pictures/icon (12).png`, digest),
  ).toEqual(['/sdcard/Pictures/icon.png', '/sdcard/Pictures/icon (12).png']);
});
it('preserves different contents and paths outside the fixture directory', () => {
  const values = [
    `${'b'.repeat(64)}  /sdcard/Pictures/icon.png`,
    `${digest}  /sdcard/Download/icon.png`,
    `${digest}  /sdcard/Pictures/other.png`,
    `${digest}  /sdcard/Pictures/icon/../other.png`,
    `\\${digest}  /sdcard/Pictures/icon\\n.png`,
  ];
  expect(ownedFixturePhotos(values.join('\n'), digest)).toEqual([]);
});
it('rejects an unverified asset digest', () => {
  expect(() => ownedFixturePhotos('', 'missing')).toThrow('Invalid fixture asset hash');
});
