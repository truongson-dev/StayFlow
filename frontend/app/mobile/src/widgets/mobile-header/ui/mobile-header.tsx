import type { ComponentProps } from 'react';
import { MobileSubHeader, Stack, Text } from '../../../shared/mobile-ui';
import { MobileHeaderRefresh } from './header-refresh';

/** Shared mobile back/title row; App supplies navigation and permission-aware actions. */
export function MobileHeader({
  title,
  busy,
  onBack,
  titleFontWeight,
  titleFontSize,
  titleLineHeight,
}: {
  title?: string;
  busy: boolean;
  onBack?: () => void;
  titleFontWeight?: ComponentProps<typeof Text>['fontWeight'];
  titleFontSize?: ComponentProps<typeof Text>['fontSize'];
  titleLineHeight?: ComponentProps<typeof Text>['lineHeight'];
}) {
  if (!onBack && !title) return null;

  return (
    <Stack paddingHorizontal="$lg" paddingTop={0} flexShrink={0} backgroundColor="$surfaceWhiteThemed">
      <MobileSubHeader
        title={title}
        onBack={onBack}
        busy={busy}
        titleFontWeight={titleFontWeight}
        titleFontSize={titleFontSize}
        titleLineHeight={titleLineHeight}
        action={<MobileHeaderRefresh busy={busy} />}
      />
    </Stack>
  );
}
