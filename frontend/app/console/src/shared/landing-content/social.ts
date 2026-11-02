import { YOUTUBE_CHANNEL_URL } from './videos';

/* Public StayFlow pages shown as icon links in the hero and the footer. LinkedIn is not listed: there is no page yet. */

export const FACEBOOK_PAGE_URL = 'https://www.facebook.com/profile.php?id=61595674136644';

/* One official Zalo destination is shared by the floating chat button, closing CTA and footer contact. */
export const ZALO_URL = 'https://zalo.me/1535711446015059916';

export type SocialId = 'facebook' | 'youtube';
export type SocialLink = { id: SocialId; label: string; href: string };

export const SOCIAL_LINKS: SocialLink[] = [
  { id: 'facebook', label: 'Facebook', href: FACEBOOK_PAGE_URL },
  { id: 'youtube', label: 'YouTube', href: YOUTUBE_CHANNEL_URL },
];
