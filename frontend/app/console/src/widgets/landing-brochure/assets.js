import { websitePath } from '@/shared/landing-platform';

/** Resolve product-brochure assets through the landing deployment prefix. */
export const asset = (rel) => websitePath(`/brochure/assets/${rel}`);
