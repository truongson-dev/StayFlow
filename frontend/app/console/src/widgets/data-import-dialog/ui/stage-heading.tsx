import type { ReactNode } from 'react';
import { Text, YStack } from '@di/ui';
import { ImportDataIllustration, type ImportDataScene } from '@di/ui/import-data.web';

/** The centered top of a step: its picture, a bold heading and one plain sentence under it. */
export function StageHeading({
  scene,
  title,
  children,
}: {
  scene: ImportDataScene;
  title: string;
  children?: ReactNode;
}) {
  return (
    <YStack alignItems="center" gap={12} paddingVertical={8} minWidth={0}>
      <ImportDataIllustration scene={scene} />
      <Text role="heading" aria-level={3} fontSize={20} lineHeight={28} fontWeight="700" textAlign="center">
        {title}
      </Text>
      {children && (
        <Text muted fontSize={14} lineHeight={22} textAlign="center" maxWidth={520}>
          {children}
        </Text>
      )}
    </YStack>
  );
}
