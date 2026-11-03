import { websitePath } from '@/shared/landing-platform';
import { LinkButton } from '@di/ui/marketing.web';
import { Text, YStack } from '@di/ui';
export default function NotFoundPage() {
  return (
    <YStack render="main" padding="$xl" paddingTop={120} gap="$lg">
      <Text render="h1" display="block" variant="hero">
        404
      </Text>
      <LinkButton noTextWrap href={websitePath('/')}>
        StayFlow
      </LinkButton>
    </YStack>
  );
}
