import type { Lang } from '../../landing-i18n';
import type { GuideTopic } from '../../landing-routing';
import type { DocBlock } from '../document';
import { DEMO_VIDEOS, type DemoVideo } from '../videos';

/* Demo videos sit inside the article step they demonstrate. The videos are spoken in Vietnamese, so the
   other languages carry a note instead of a translation. */

/** `after` is the index of the text block the video follows, like the figure placements. */
type Placement = { section: string; after: number; video: DemoVideo };

export const GUIDE_VIDEOS: Record<GuideTopic, Placement[]> = {
  console: [
    { section: 'dang-nhap', after: 0, video: DEMO_VIDEOS.getStarted },
    { section: 'thanh-vien', after: 0, video: DEMO_VIDEOS.staffAccounts },
    { section: 'phong', after: 0, video: DEMO_VIDEOS.declareRooms },
  ],
  extension: [{ section: 'ca-lam-viec', after: 0, video: DEMO_VIDEOS.frontDeskExtension }],
  mobile: [
    { section: 'ca-lam-viec', after: 0, video: DEMO_VIDEOS.staffApp },
    { section: 'nhan-viec', after: 0, video: DEMO_VIDEOS.guestRequests },
    { section: 'nhan-viec', after: 0, video: DEMO_VIDEOS.checkoutHousekeeping },
    { section: 'hoan-thanh', after: 0, video: DEMO_VIDEOS.roomIncident },
  ],
  guest: [{ section: 'quet-qr', after: 0, video: DEMO_VIDEOS.guestSelfCheckIn }],
  support: [],
};

const VIDEO_COPY: Record<Lang, { playLabel: string; note?: string }> = {
  vi: { playLabel: 'Phát video' },
  en: { playLabel: 'Play video', note: 'The video is in Vietnamese.' },
  ko: { playLabel: '동영상 재생', note: '동영상은 베트남어로 진행됩니다.' },
};

export const localizeVideo = (video: DemoVideo, lang: Lang): Extract<DocBlock, { kind: 'video' }> => ({
  kind: 'video',
  videoId: video.id,
  thumbnail: video.thumbnail,
  title: video.title,
  ...VIDEO_COPY[lang],
});
