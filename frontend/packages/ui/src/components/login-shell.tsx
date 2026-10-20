import type { PropsWithChildren, ReactNode } from 'react';
import { isWeb, XStack, YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import { SvgAsset } from './svg-asset';
import { ChevronDown, Globe, HelpCircle } from '../icons';
import { loginWaveAsset } from '../assets/illustrations/login-wave';
import { diidCompanyAsset } from '../assets/index';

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
  onLocale: (locale: T) => void;
  onHelp: () => void;
  termsHref?: string;
  privacyHref?: string;
  onTerms?: () => void;
  onPrivacy?: () => void;
  feedback?: ReactNode;
  /** "Phiên bản X · Kiểm tra cập nhật" (AppUpdateFooter); it then names the version instead of the copyright line. */
  update?: ReactNode;
}

export function LoginShell<T extends string>(p: LoginShellProps<T>) {
  const legal = (label: string, href: string | undefined, onPress?: () => void) =>
    isWeb ? (
      <Button asChild intent="link" fontSize={13} minHeight={48} height="auto">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'inherit', font: 'inherit', textDecoration: 'none' }}
        >
          {label}
        </a>
      </Button>
    ) : (
      <Button intent="link" fontSize={13} minHeight={48} height="auto" onPress={onPress}>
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
      <YStack width="100%" flexGrow={1} minHeight={isWeb ? '100dvh' : undefined} paddingTop={20}>
        <XStack paddingHorizontal={isWeb ? 24 : '$lg'} gap={12} alignItems="center" flexWrap="wrap">
          <YStack borderRadius={6} overflow="hidden">
            <SvgAsset asset={diidCompanyAsset} width={40} height={40} label="StayFlow" />
          </YStack>
          <YStack flex={1} minWidth={100} gap={2}>
            <Text fontSize={20} lineHeight={26} fontWeight="700">
              StayFlow
            </Text>
            {(p.hotelName || p.subtitle) && (
              <Text variant="caption" color="$muted">
                {p.hotelName || p.subtitle}
              </Text>
            )}
          </YStack>
          <Button intent="ghost" paddingHorizontal={4} aria-expanded={p.languageOpen} onPress={p.onLanguageMenu}>
            <Globe size={18} />
            {p.languages.find((language) => language.value === p.locale)?.label}
            <ChevronDown size={16} />
          </Button>
        </XStack>
        {p.languageOpen && (
          <XStack
            paddingHorizontal={isWeb ? 24 : '$lg'}
            paddingTop={8}
            gap={8}
            flexWrap="wrap"
            role="group"
            aria-label={p.labels.language}
          >
            {p.languages.map((language) => (
              <Button
                key={language.value}
                flexGrow={1}
                flexBasis={90}
                minWidth={0}
                intent={p.locale === language.value ? 'secondary' : 'outline'}
                aria-pressed={p.locale === language.value}
                onPress={() => p.onLocale(language.value)}
              >
                {language.label}
              </Button>
            ))}
          </XStack>
        )}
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
        <YStack
          flexGrow={1}
          flexShrink={0}
          paddingHorizontal={isWeb ? 24 : '$lg'}
          paddingTop={12}
          paddingBottom={24}
          gap={8}
        >
          {p.children}
        </YStack>
        <YStack
          paddingHorizontal={isWeb ? 24 : '$lg'}
          paddingTop={16}
          paddingBottom={20}
          gap={12}
          borderTopWidth={1}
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
          <Button intent="ghost" fontSize={18} fontWeight="600" aria-expanded={p.helpOpen} onPress={p.onHelp}>
            <HelpCircle size={22} />
            {p.labels.help}
          </Button>
          <XStack gap={12} flexWrap="wrap" justifyContent="center">
            {legal(p.labels.terms, p.termsHref, p.onTerms)}
            {legal(p.labels.privacy, p.privacyHref, p.onPrivacy)}
          </XStack>
          <Text
            variant="caption"
            color="$muted"
            textAlign="center"
          >{`© DiiD · StayFlow${p.version && !p.update ? ` v${p.version}` : ''}`}</Text>
          {p.update}
          {p.feedback}
        </YStack>
      </YStack>
    </YStack>
  );
}
