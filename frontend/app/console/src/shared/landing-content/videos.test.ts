import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEMO_VIDEOS, LANDING_VIDEOS } from './videos';

const publicDir = fileURLToPath(new URL('../../../public/landing-page', import.meta.url));

describe('landing videos', () => {
  it('lists distinct YouTube videos with a picker label', () => {
    expect(LANDING_VIDEOS.length).toBeGreaterThan(1);
    expect(new Set(LANDING_VIDEOS.map((v) => v.id)).size).toBe(LANDING_VIDEOS.length);
    for (const video of LANDING_VIDEOS) {
      expect(video.id).toMatch(/^[\w-]{11}$/);
      expect(video.label.trim()).not.toBe('');
      expect(video.title.trim()).not.toBe('');
    }
  });

  it('ships a distinct local poster for every video', () => {
    const videos = Object.values(DEMO_VIDEOS);
    expect(new Set(videos.map((v) => v.thumbnail)).size).toBe(videos.length);
    for (const video of videos) {
      expect(video.thumbnail).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(existsSync(`${publicDir}/thumbnails/${video.thumbnail}.webp`), video.thumbnail).toBe(true);
    }
  });
});
