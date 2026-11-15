import type { SvgAssetSource } from '../types';

// Filled send mark for the themed circular composer action.
const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
  <path fill="#FFFFFF" d="M4.7 4.6c-.9-.55-1.96.3-1.67 1.32l1.46 5.1c.12.42.5.71.94.71h5.13c.5 0 .5.54 0 .54H5.43a.98.98 0 0 0-.94.71l-1.46 5.1c-.29 1.02.77 1.87 1.67 1.32l15.72-6.5c.9-.37.9-1.43 0-1.8L4.7 4.6Z"/>
</svg>`;

export const mobileSendAsset: SvgAssetSource = {
  xml,
  width: 24,
  height: 24,
  get uri() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  },
};
