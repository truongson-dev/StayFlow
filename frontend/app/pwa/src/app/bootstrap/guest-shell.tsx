import type { ReactNode } from 'react';
import { Globe, Bed, Button, SvgAsset, diidCompanyAsset, Moon, Sun, Text, XStack, YStack, type UITheme } from '@di/ui';
import { CardActionsMenu } from '@di/ui/desktop.web';
import { localeLabels, locales } from '@repo/shared/i18n';
import { setGuestLanguage, useGuestViewport } from '@/shared/platform';
import { useGuestText } from '@/shared/lib';
import { guestFontFamily } from '../config/ui';

/** Verified stay identity or the public declaration's hotel; no hotel is inferred from a credential. */
type GuestHotel = { accommodationName: string; roomCode?: string };

/** A single responsive header row. Identity yields width to the compact, reachable header actions. */
export function GuestShell({
  theme,
  setTheme,
  hotel,
  actions,
  children,
}: {
  theme: UITheme;
  setTheme: (theme: UITheme) => void;
  hotel?: GuestHotel | null;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t, locale } = useGuestText();
  // The layout viewport, which an on-screen keyboard does not change: the header chrome never re-flows while typing.
  const viewport = useGuestViewport();
  const roomy = Boolean(hotel?.roomCode) && viewport.width >= 360 && viewport.height >= 640;
  const logoSize = roomy ? 44 : 32;
  return (
    <YStack
      data-pwa-shell
      // Full screen height, not the shrinking visual viewport: iOS pans the page when the keyboard opens, so a shell
      // sized to the visual viewport and anchored at the top would be pushed past the status bar. The keyboard overlays
      // the bottom and the browser's focus-scroll brings the field above it.
      height="100dvh"
      backgroundColor="$background"
      alignItems="center"
      style={{
        fontFamily: guestFontFamily,
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}
    >
      <YStack width="100%" maxWidth={480} height="100%" minHeight={0} backgroundColor="$background">
        <XStack paddingHorizontal={12} paddingVertical={roomy ? 12 : 8} alignItems="center" gap={8} flexShrink={0}>
          <YStack
            flexShrink={0}
            borderRadius="$radius.circle"
            borderWidth={2}
            borderColor="$background"
            shadowColor="$primary"
            shadowOpacity={0.2}
            shadowRadius={8}
            shadowOffset={{ width: 0, height: 3 }}
          >
            <YStack borderRadius="$radius.circle" overflow="hidden">
              <SvgAsset asset={diidCompanyAsset} width={logoSize} height={logoSize} label="DIID" />
            </YStack>
          </YStack>
          <YStack flex={1} minWidth={0} gap={2}>
            <div title={hotel?.accommodationName ?? 'StayFlow'}>
              <Text
                fontSize={roomy ? 17 : 14}
                lineHeight={roomy ? 22 : 20}
                fontWeight="700"
                numberOfLines={2}
                style={{ overflowWrap: 'anywhere' }}
              >
                {hotel?.accommodationName ?? 'StayFlow'}
              </Text>
            </div>
            {hotel?.roomCode && (
              <XStack alignItems="center" gap="$xs" minWidth={0}>
                <Bed size={16} color="$actionTextThemed" aria-hidden />
                <Text fontSize={roomy ? 14 : 12} lineHeight={18} muted numberOfLines={1} flexShrink={1}>
                  {t('Phòng {0}', hotel.roomCode)}
                </Text>
              </XStack>
            )}
          </YStack>
          <XStack alignItems="center" gap="$xs" flexShrink={0}>
            <CardActionsMenu
              label={t('Ngôn ngữ')}
              appearance="comfortable"
              width={160}
              options={locales.map((value) => ({
                label: localeLabels[value],
                lang: value,
                selected: value === locale,
                onSelect: () => setGuestLanguage(value),
              }))}
              trigger={({ expanded, controls, onPress }) => (
                <Button
                  intent="ghost"
                  compactIcon
                  iconOnly
                  aria-label={t('Ngôn ngữ: {0}', localeLabels[locale])}
                  aria-haspopup="menu"
                  aria-expanded={expanded}
                  aria-controls={controls}
                  onPress={onPress}
                >
                  <Globe size={20} color="$actionTextThemed" />
                </Button>
              )}
            />
            <Button
              intent="ghost"
              compactIcon
              iconOnly
              aria-label={theme === 'light' ? t('Chế độ tối') : t('Chế độ sáng')}
              onPress={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            >
              {theme === 'light' ? (
                <Moon size={20} color="$actionTextThemed" />
              ) : (
                <Sun size={20} color="$actionTextThemed" />
              )}
            </Button>
            {actions}
          </XStack>
        </XStack>
        {children}
      </YStack>
    </YStack>
  );
}
