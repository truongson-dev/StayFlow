import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppUpdatePrompt, Bell, Button, Input, Text, UIProvider, XStack, YStack } from '../src';
function UpdateFixture() {
  const [applied, setApplied] = useState(0);
  return (
    <YStack minHeight="100vh" backgroundColor="$background">
      <XStack padding={12} gap={12} justifyContent="space-between" borderBottomWidth={1} borderColor="$borderColor">
        <Text fontWeight="700">StayFlow</Text>
        <XStack gap={4} alignItems="center">
          <AppUpdatePrompt action="reload" busy={false} onApply={() => setApplied((n) => n + 1)} />
          <Button intent="ghost" iconOnly aria-label="Notifications">
            <Bell size={20} />
          </Button>
        </XStack>
      </XStack>
      <YStack padding={16} gap={16} data-testid="content">
        <Text>Form remains in place</Text>
        <Input aria-label="Unsaved draft" defaultValue="Draft stays here" />
        <Text role="status">Applied: {applied}</Text>
      </YStack>
    </YStack>
  );
}
createRoot(document.getElementById('root')!).render(
  <UIProvider>
    <UpdateFixture />
  </UIProvider>,
);
