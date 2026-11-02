import DocumentReader from '@/widgets/landing-document-reader';
import { getTermsContent } from '@/shared/landing-content';
import { useI18n } from '@/shared/landing-i18n';

/* Terms of use — content follows the language carried by the URL. */
export default function TermsOfUsePage() {
  const { lang } = useI18n();
  return <DocumentReader content={getTermsContent(lang)} />;
}
