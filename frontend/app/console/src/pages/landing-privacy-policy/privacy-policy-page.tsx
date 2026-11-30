import DocumentReader from '@/widgets/landing-document-reader';
import { getPrivacyContent } from '@/shared/landing-content';
import { useI18n } from '@/shared/landing-i18n';

/* Privacy policy — content follows the language carried by the URL. */
export default function PrivacyPolicyPage() {
  const { lang } = useI18n();
  return <DocumentReader content={getPrivacyContent(lang)} />;
}
