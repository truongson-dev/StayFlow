import type { SvgAssetSource } from '../types';

const xml =
  '<svg width="30" height="30" viewBox="0 0 30 30" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M6 5.5H24A3.5 3.5 0 0 1 27.5 9V19A3.5 3.5 0 0 1 24 22.5H13L6 27V22.5A3.5 3.5 0 0 1 2.5 19V9A3.5 3.5 0 0 1 6 5.5Z" stroke="#186E88" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 12H22M8 17H18" stroke="#186E88" stroke-width="1.7" stroke-linecap="round"/></svg>';

export const mobileCommunicationChannelAsset: SvgAssetSource = {
  xml,
  width: 26,
  height: 26,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
