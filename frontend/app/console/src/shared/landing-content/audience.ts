import type { AudienceRole } from '../landing-i18n';
import type { GuideTopic } from '../landing-routing';

/** Editorial context photos, not customer portraits or product endorsements.
 * Source pages and optimized local files are recorded in docs/audience-photos.md.
 */
export const AUDIENCE_MEDIA = {
  owner: {
    src: '/team/audience-owner.webp',
    focus: '52% 45%',
    creator: 'Vitaly Gariev',
    source: 'https://unsplash.com/photos/man-in-suit-working-on-laptop-in-cafe-TXJcuhbSNKM',
    topic: 'console',
    icon: 'shield',
    tone: 'teal',
    points: ['bed', 'users', 'building'],
  },
  operator: {
    src: '/team/audience-operator.webp',
    focus: '56% 50%',
    creator: 'Arun K',
    source: 'https://unsplash.com/photos/man-works-on-a-laptop-at-a-cafe-XHRaxIB8IiY',
    topic: 'mobile',
    icon: 'users',
    tone: 'amber',
    points: ['users', 'clock', 'shield'],
  },
  reception: {
    src: '/team/audience-reception.webp',
    focus: '58% 50%',
    creator: 'Bluestonex',
    source: 'https://unsplash.com/photos/woman-using-a-tablet-at-a-reception-desk-Li6MH3rfyPo',
    topic: 'extension',
    icon: 'desk',
    tone: 'blue',
    points: ['qr', 'bell', 'bed'],
  },
  housekeeping: {
    src: '/team/request-housekeeping.webp',
    focus: '50% 50%',
    creator: 'Mauro Romero',
    source: 'https://unsplash.com/photos/K9HhYNXIg_I',
    topic: 'mobile',
    icon: 'broom',
    tone: 'green',
    points: ['clock', 'camera', 'users'],
  },
  guest: {
    src: '/team/audience-guest.webp',
    focus: '40% 50%',
    creator: 'Nguyen Minh',
    source: 'https://unsplash.com/photos/woman-looks-at-her-phone-outside-a-hotel-2IizTR7gowg',
    topic: 'guest',
    icon: 'users',
    tone: 'violet',
    points: ['bell', 'clock', 'qr'],
  },
} as const satisfies Record<
  AudienceRole,
  {
    src: string;
    focus: string;
    creator: string;
    source: string;
    topic: GuideTopic;
    icon: string;
    tone: string;
    points: readonly [string, string, string];
  }
>;
