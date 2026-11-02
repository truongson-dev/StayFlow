import type { Lang } from '../../landing-i18n';
import type { DocumentContent } from '../document';
import { privacyVi } from './privacy-vi';
import { privacyEn } from './privacy-en';
import { privacyKo } from './privacy-ko';
import { termsVi } from './terms-vi';
import { termsEn } from './terms-en';
import { termsKo } from './terms-ko';

const privacy: Record<Lang, DocumentContent> = { vi: privacyVi, en: privacyEn, ko: privacyKo };
const terms: Record<Lang, DocumentContent> = { vi: termsVi, en: termsEn, ko: termsKo };

export const getPrivacyContent = (lang: Lang): DocumentContent => privacy[lang];
export const getTermsContent = (lang: Lang): DocumentContent => terms[lang];
