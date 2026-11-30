import { useRef, type PropsWithChildren, type ReactNode } from 'react';
import { Image, isWeb, XStack, YStack } from '../primitives';
import { Button } from '@di/ui';
import { PickerPopover } from './picker-popover';
import { Text } from '@di/ui';
import { SvgAsset } from '@di/ui';
import { Check, ChevronDown, Globe, HelpCircle, X } from '../icons';
import { loginOrbitAsset } from '../assets/illustrations/login-orbit';
import loginHotelIllustration from '../assets/illustrations/login-hotel-v2.png';
import loginTaskIllustration from '../assets/illustrations/login-task-clock.png';
import { loginWaveAsset } from '../assets/illustrations/login-wave';
import { diidCompanyRoundAsset } from '../assets/index';

export interface LoginShellProps<T extends string> extends PropsWithChildren {
  hotelName?: string;
  subtitle?: string;
  version?: string;
  locale: T;
  languages: readonly { value: T; label: string }[];
  languageOpen: boolean;
  helpOpen: boolean;
  labels: { language: string; help: string; helpDescription: string; close: string; terms: string; privacy: string };
  onLanguageMenu: () => void;
  onLanguageDismiss?: () => void;
  onLocale: (locale: T) => void;
  onHelp: () => void;
  termsHref?: string;
  privacyHref?: string;
  onTerms?: () => void;
  onPrivacy?: () => void;
  feedback?: ReactNode;
  /** "Phiên bản X · Kiểm tra cập nhật" (AppUpdateFooter); it then names the version instead of the copyright line. */
  update?: ReactNode;
  /** Native keyboard state: the branded hero compresses before the IME covers the form. */
  keyboardVisible?: boolean;
  welcome?: {
    title: string;
    subtitle: string;
    agreement: string;
    agreementSuffix: string;
  };
}

export function LoginShell<T extends string>(p: LoginShellProps<T>) {
  const compact = Boolean(p.welcome && p.keyboardVisible);
  const languageAnchor = useRef(null);
  const dismissLanguage = p.onLanguageDismiss ?? p.onLanguageMenu;
  const welcomeLegal = Boolean(p.welcome);
  const legalFontSize = compact ? 11 : welcomeLegal ? 12 : 13;
  const legalLineHeight = compact ? 15 : welcomeLegal ? 16 : 18;
  const legalMinHeight = compact ? 24 : welcomeLegal ? 28 : 48;
  const legal = (label: string, href: string | undefined, onPress?: () => void) =>
    isWeb ? (
      <Button asChild intent="link" fontSize={legalFontSize} minHeight={legalMinHeight} height="auto">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: 'inherit',
            font: 'inherit',
            lineHeight: `${legalLineHeight}px`,
            textDecoration: 'none',
          }}
        >
          {label}
        </a>
      </Button>
    ) : (
      <Button
        intent="link"
        fontSize={legalFontSize}
        textProps={{ lineHeight: legalLineHeight }}
        minHeight={legalMinHeight}
        height="auto"
        hitSlop={welcomeLegal ? { top: compact ? 10 : 8, bottom: compact ? 10 : 8, left: 3, right: 3 } : undefined}
        onPress={onPress}
      >
        {label}
      </Button>
    );
  return (
    <YStack
      width="100%"
      flexGrow={1}
      minHeight={isWeb ? '100dvh' : undefined}
      backgroundColor="$background"
      alignItems="center"
    >
      <YStack
        width="100%"
        maxWidth={540}
        alignSelf="center"
        flexGrow={1}
        minHeight={isWeb ? '100dvh' : undefined}
        paddingTop={8}
      >
        <XStack
          paddingHorizontal={isWeb ? 24 : '$lg'}
          gap={12}
          alignItems="center"
          justifyContent="flex-start"
          flexWrap="wrap"
        >
          <YStack borderRadius={20} overflow="hidden">
            <SvgAsset asset={diidCompanyRoundAsset} width={40} height={40} label="DiiD" />
          </YStack>
          <YStack flex={1} minWidth={100} gap={2}>
            <Text fontSize={20} lineHeight={26} fontWeight="700">
              StayFlow
            </Text>
            {!p.welcome && (p.hotelName || p.subtitle) && (
              <Text variant="caption" color="$muted">
                {p.hotelName || p.subtitle}
              </Text>
            )}
          </YStack>
          <Button
            ref={languageAnchor}
            intent={p.welcome ? 'outline' : 'ghost'}
            compactAction
            aria-label={p.labels.language}
            aria-expanded={p.languageOpen}
            onPress={p.onLanguageMenu}
          >
            <Globe size={16} />
            {p.languages.find((language) => language.value === p.locale)?.label}
            <ChevronDown size={14} />
          </Button>
        </XStack>
        <PickerPopover
          open={p.languageOpen}
          anchor={languageAnchor}
          label={p.labels.language}
          surfaceTone="white"
          onDismiss={dismissLanguage}
        >
          <YStack width="100%" minWidth={isWeb ? 300 : undefined} maxWidth={420} gap={16}>
            <XStack alignItems="center" gap={12}>
              <Text flex={1} accessibilityRole="header" fontSize={22} lineHeight={28} fontWeight="700">
                {p.labels.language}
              </Text>
              <Button intent="ghost" compactIcon aria-label={p.labels.close} onPress={dismissLanguage}>
                <X size={22} />
              </Button>
            </XStack>
            <YStack gap={10} role="radiogroup" aria-label={p.labels.language}>
              {p.languages.map((language) => {
                const selected = p.locale === language.value;
                return (
                  <Button
                    key={language.value}
                    width="100%"
                    intent={selected ? 'secondary' : 'ghost'}
                    compactAction
                    justifyContent="flex-start"
                    role="radio"
                    aria-checked={selected}
                    onPress={() => p.onLocale(language.value)}
                  >
                    <Globe size={18} color="$mobileActionLink" />
                    <Text flex={1} minWidth={0} textAlign="left" fontSize={16} lineHeight={22} fontWeight="600">
                      {language.label}
                    </Text>
                    {selected && <Check size={21} color="$mobileActionLink" strokeWidth={2.5} />}
                  </Button>
                );
              })}
            </YStack>
          </YStack>
        </PickerPopover>
        {p.welcome ? (
          <YStack
            position="relative"
            height={compact ? 24 : 248}
            opacity={compact ? 0 : 1}
            overflow="hidden"
            pointerEvents="none"
            aria-hidden={compact}
            accessibilityElementsHidden={compact}
            importantForAccessibility={compact ? 'no-hide-descendants' : 'auto'}
          >
            <YStack
              position="absolute"
              inset={0}
              zIndex={0}
              pointerEvents="none"
              aria-hidden={true}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <SvgAsset asset={loginOrbitAsset} width="100%" height={248} />
              <Image
                {...(isWeb ? { src: loginTaskIllustration as unknown as string } : { source: loginTaskIllustration })}
                testID="login-task-illustration"
                position="absolute"
                top={26}
                left="47%"
                width={64}
                height={52}
                resizeMode="contain"
                pointerEvents="none"
                aria-hidden={true}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              />
              <Image
                {...(isWeb ? { src: loginHotelIllustration as unknown as string } : { source: loginHotelIllustration })}
                testID="login-hotel-illustration"
                position="absolute"
                top={77}
                right="4%"
                width={116}
                height={90}
                resizeMode="contain"
                pointerEvents="none"
                aria-hidden={true}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              />
            </YStack>
            <YStack
              position="absolute"
              zIndex={1}
              left={isWeb ? 24 : '$lg'}
              right={isWeb ? 24 : '$lg'}
              top={64}
              maxWidth={220}
              gap={6}
            >
              <Text
                testID="sign-in-title"
                role="heading"
                aria-level={1}
                fontSize={30}
                lineHeight={34}
                fontWeight="700"
                color="$mobileActionLink"
              >
                {`StayFlow\n${p.welcome.title}`}
              </Text>
              <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
                {p.welcome.subtitle}
              </Text>
            </YStack>
          </YStack>
        ) : (
          <YStack
            marginTop={12}
            height={52}
            overflow="hidden"
            aria-hidden={true}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <SvgAsset asset={loginWaveAsset} width="100%" height={52} />
          </YStack>
        )}
        <YStack
          flexGrow={1}
          flexShrink={0}
          marginTop={p.welcome ? -16 : 0}
          paddingHorizontal={isWeb ? 24 : '$lg'}
          paddingTop={p.welcome ? 0 : 12}
          paddingBottom={p.welcome ? 12 : 24}
          gap={8}
        >
          {p.children}
        </YStack>
        <YStack
          paddingHorizontal={isWeb ? 24 : '$lg'}
          paddingTop={compact ? 0 : p.welcome ? 6 : 16}
          paddingBottom={compact ? 4 : p.welcome ? 14 : 20}
          gap={compact ? 0 : p.welcome ? 6 : 12}
          borderTopWidth={p.welcome ? 0 : 1}
          borderColor="$borderColor"
        >
          {p.helpOpen && (
            <YStack gap={16} padding={16} borderWidth={1} borderColor="$borderColor" borderRadius="$field">
              <Text role="heading" fontSize={18} fontWeight="600">
                {p.labels.help}
              </Text>
              <Text>{p.labels.helpDescription}</Text>
              <Button onPress={p.onHelp}>{p.labels.close}</Button>
            </YStack>
          )}
          {!p.welcome && (
            <Button intent="ghost" fontSize={18} fontWeight="600" aria-expanded={p.helpOpen} onPress={p.onHelp}>
              <HelpCircle size={22} />
              {p.labels.help}
            </Button>
          )}
          {p.welcome ? (
            <YStack alignItems="center" gap={0}>
              <Text fontSize={compact ? 11 : 12} lineHeight={compact ? 15 : 16} color="$muted" textAlign="center">
                {p.welcome.agreement}
              </Text>
              <XStack alignItems="center" justifyContent="center" gap={2} flexWrap="wrap">
                {legal(p.labels.terms, p.termsHref, p.onTerms)}
                <Text fontSize={compact ? 11 : 12} lineHeight={compact ? 15 : 16} color="$muted">
                  &amp;
                </Text>
                {legal(p.labels.privacy, p.privacyHref, p.onPrivacy)}
                <Text fontSize={compact ? 11 : 12} lineHeight={compact ? 15 : 16} color="$muted">
                  {p.welcome.agreementSuffix}
                </Text>
              </XStack>
            </YStack>
          ) : (
            <>
              <XStack gap={12} flexWrap="wrap" justifyContent="center">
                {legal(p.labels.terms, p.termsHref, p.onTerms)}
                {legal(p.labels.privacy, p.privacyHref, p.onPrivacy)}
              </XStack>
              <Text
                variant="caption"
                color="$muted"
                textAlign="center"
              >{`© DiiD · StayFlow${p.version && !p.update ? ` v${p.version}` : ''}`}</Text>
            </>
          )}
          {!compact && p.update}
          {!compact && p.feedback}
        </YStack>
      </YStack>
    </YStack>
  );
}
