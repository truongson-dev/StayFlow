import { brandColors } from '../application-colors';
import { createUIConfig } from '../config';
import { Children, type AnchorHTMLAttributes, type CSSProperties, type MouseEvent } from 'react';
import { Button, type ButtonProps } from './button';
import type { ReactNode } from 'react';
import { Text } from './typography';
import { YStack } from 'tamagui';

export { SelectPopover } from './select-popover.web';
export type { SelectPopoverProps } from './select-popover.web';

/** Editorial presentation only; callers own all copy and navigation. */
export function SectionHeading({
  eyebrow,
  title,
  desc,
  align = 'center',
}: {
  eyebrow?: string;
  title: string;
  desc?: string;
  align?: 'center' | 'left';
}) {
  return (
    <YStack
      maxWidth={768}
      marginHorizontal={align === 'center' ? 'auto' : 0}
      alignItems={align === 'center' ? 'center' : 'flex-start'}
    >
      {eyebrow && (
        <Text color="$primary" marginBottom={12}>
          {eyebrow}
        </Text>
      )}
      <Text
        render="h2"
        fontSize={48}
        lineHeight={58}
        $compact={{ fontSize: 26, lineHeight: 34 }}
        fontWeight="600"
        textAlign={align}
        style={{ textWrap: 'balance' }}
      >
        {title}
      </Text>
      {desc && (
        <Text
          render="p"
          muted
          textAlign={align}
          fontSize={18}
          lineHeight={28}
          marginTop={16}
          $compact={{ fontSize: 16, lineHeight: 24 }}
        >
          {desc}
        </Text>
      )}
    </YStack>
  );
}
export function EditorialColumn({
  overline,
  title,
  desc,
  points,
  note,
  className,
}: {
  overline: string;
  title: string;
  desc: string;
  points: string[];
  note: string;
  className?: string;
}) {
  return (
    <YStack className={className}>
      <YStack flexDirection="row" alignItems="center" gap={12}>
        <YStack width={32} height={1} backgroundColor="$primary" />
        <Text color="$primary" fontSize={12.5} fontWeight="600" textTransform="uppercase" letterSpacing={1.75}>
          {overline}
        </Text>
      </YStack>
      <Text
        render="h2"
        fontSize={40}
        lineHeight={50}
        $compact={{ fontSize: 26, lineHeight: 34 }}
        fontWeight="600"
        marginTop={16}
        style={{ textWrap: 'balance' }}
      >
        {title}
      </Text>
      <Text render="p" muted fontSize={18} lineHeight={28} marginTop={16} $compact={{ fontSize: 16, lineHeight: 24 }}>
        {desc}
      </Text>
      <YStack marginTop={36} borderTopWidth={1} borderColor="$borderColor">
        {points.map((point, i) => (
          <YStack
            key={point}
            flexDirection="row"
            alignItems="baseline"
            gap={12}
            paddingVertical={16}
            borderBottomWidth={1}
            borderColor="$borderColor"
          >
            <Text color="$primary" fontSize={13} fontWeight="600">
              {String(i + 1).padStart(2, '0')}.
            </Text>
            <Text flex={1} fontSize={15} lineHeight={24}>
              {point}
            </Text>
          </YStack>
        ))}
      </YStack>
      <Text
        render="p"
        marginTop={32}
        borderLeftWidth={2}
        borderColor="$primary"
        paddingLeft={16}
        fontSize={15}
        fontWeight="500"
        lineHeight={24}
      >
        {note}
      </Text>
    </YStack>
  );
}
export function Icon({
  name,
  className = 'h-5 w-5',
  variant = 'outline',
}: {
  name?: string;
  className?: string;
  variant?: 'outline' | 'solid';
}) {
  const solidPaths: Record<string, ReactNode> = {
    shield: (
      <path fillRule="evenodd" d="M12 2 3 6v6c0 5 4 8.5 9 11 5-2.5 9-6 9-11V6l-9-4Zm0 4 5 2v4c0 3-2 5.3-5 7V6Z" />
    ),
    building: (
      <path
        fillRule="evenodd"
        d="M5 2h14v19h3v2H2v-2h3V2Zm3 3v3h3V5H8Zm5 0v3h3V5h-3Zm-5 5v3h3v-3H8Zm5 0v3h3v-3h-3Zm-3 7v4h4v-4h-4Z"
      />
    ),
    bed: (
      <>
        <path d="M2 5h2v9h18v7h-2v-3H4v3H2V5Z" />
        <circle cx="7" cy="10" r="2" />
        <path d="M11 8h7a4 4 0 0 1 4 4v1H11V8Z" />
      </>
    ),
    wrench: (
      <path d="M21.4 3.7 17 8.1l-2.8-2.8 4.4-4.4a6.5 6.5 0 0 0-8.2 8.2L2 17.5a2.8 2.8 0 0 0 4 4l8.4-8.4a6.5 6.5 0 0 0 7-9.4Z" />
    ),
    chart: (
      <>
        <rect x="2" y="12" width="5" height="10" rx="1" />
        <rect x="9.5" y="2" width="5" height="20" rx="1" />
        <rect x="17" y="7" width="5" height="15" rx="1" />
      </>
    ),
    target: (
      <>
        <path
          fillRule="evenodd"
          d="M12 2a10 10 0 1 0 10 10h-3a7 7 0 1 1-7-7V2Zm0 5a5 5 0 1 0 5 5h-3a2 2 0 1 1-2-2V7Z"
        />
        <path d="m19 1-5 5v3l-3 3 1 1 3-3h3l5-5h-4V1Z" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="7.5" r="3.5" />
        <circle cx="17.5" cy="8.5" r="2.75" opacity="0.65" />
        <path d="M2 19a7 7 0 0 1 14 0v1a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-1Z" />
        <path d="M17.5 14a5 5 0 0 1 5 5v1a1 1 0 0 1-1 1H18v-2a9 9 0 0 0-1.4-4.9l.9-.1Z" opacity="0.65" />
      </>
    ),
    broom: (
      <>
        <path d="m18.3 2.4-8.4 9.2 2.3 2.1 8.4-9.2a1.55 1.55 0 0 0-2.3-2.1Z" />
        <path d="m8.9 11.2 4.8 4.3-1.5 2-6-5.4 2.7-.9Z" opacity="0.65" />
        <path d="m5.6 13.1 5.9 5.3-2.9 3.4a1 1 0 0 1-1.4.1l-1.5-1.3 2-2.5-1-.8-2 2.4-1.3-1.2 1.7-2.5-1-.7-1.7 2.3-1.1-1a1 1 0 0 1 .1-1.6l4.2-1.9Z" />
      </>
    ),
    camera: (
      <>
        <path
          fillRule="evenodd"
          d="M8.4 4h7.2l1.7 3H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2.7l1.7-3ZM12 9a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z"
        />
        <circle cx="12" cy="14" r="3" opacity="0.65" />
      </>
    ),

    bell: (
      <path d="M12 2a2 2 0 0 1 2 2v.35A6 6 0 0 1 18 10v5l3 3H3l3-3v-5a6 6 0 0 1 4-5.65V4a2 2 0 0 1 2-2ZM9 20h6a3 3 0 0 1-6 0Z" />
    ),
    clock: <path fillRule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 4h2v5.5l4 2-1 2-5-3V6Z" />,
    desk: <path fillRule="evenodd" d="m12 2 10 7v13h-7v-8H9v8H2V9l10-7Zm-3 6v3h6V8H9Z" />,
    qr: (
      <path
        fillRule="evenodd"
        d="M2 2h9v9H2V2Zm3 3v3h3V5H5Zm8-3h9v9h-9V2Zm3 3v3h3V5h-3ZM2 13h9v9H2v-9Zm3 3v3h3v-3H5Zm8-3h4v4h-4v-4Zm6 0h3v3h-3v-3Zm-6 6h3v3h-3v-3Zm5-2h4v5h-4v-5Z"
      />
    ),
  };
  if (variant === 'solid' && name && solidPaths[name])
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
        {solidPaths[name]}
      </svg>
    );
  const paths: Record<string, ReactNode> = {
    qr: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <path d="M14 14h3v3M20 14v0M17 20h4v-3M20 20v.01" />
      </>
    ),
    desk: (
      <>
        <path d="M3 21h18M4 21V10l8-5 8 5v11" />
        <path d="M9 21v-6h6v6" />
      </>
    ),
    admin: (
      <>
        <path d="M12 2 4 5v6c0 5 3.4 8.5 8 10 4.6-1.5 8-5 8-10V5l-8-3Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    broom: (
      <>
        <path d="M15 4 9 10M3 21c0-3 2-6 5-6l4 4c0 3-3 5-6 5H3v-3Z" />
        <path d="m14 5 5 5-3 3-5-5 3-3Z" />
      </>
    ),
    chart: (
      <>
        <path d="M3 3v18h18" />
        <path d="M7 15l3-4 3 2 4-6" />
      </>
    ),
    puzzle: (
      <>
        <path d="M4 7h3a2 2 0 1 1 4 0h3v3a2 2 0 1 1 0 4v3h-3a2 2 0 1 0-4 0H4v-3a2 2 0 1 0 0-4V7Z" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    layers: (
      <>
        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <path d="m3 13 9 5 9-5" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
        <path d="M16 6a3 3 0 0 1 0 6M21 20c0-2.4-1.4-4.5-3.5-5.4" />
      </>
    ),
    doc: (
      <>
        <path d="M6 2h8l4 4v16H6V2Z" />
        <path d="M14 2v4h4M9 13h6M9 17h6" />
      </>
    ),
    bed: (
      <>
        <path d="M3 7v12M3 13h18v6M21 13v-2a3 3 0 0 0-3-3H8" />
        <circle cx="7" cy="11" r="1.5" />
      </>
    ),
    bell: (
      <>
        <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6Z" />
        <path d="M10 19a2 2 0 0 0 4 0" />
      </>
    ),
    scan: (
      <>
        <path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2" />
        <path d="M4 12h16" />
      </>
    ),
    shield: (
      <>
        <path d="M12 2 4 5v6c0 5 3.4 8.5 8 10 4.6-1.5 8-5 8-10V5l-8-3Z" />
      </>
    ),
    zap: <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" />,
    check: <path d="m5 12 4 4L19 6" />,
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    handshake: (
      <>
        <path d="m11 17 2 2a1 1 0 0 0 1.4 0l3.6-3.6M3 12l4-4 4 3 2-2 5 5" />
        <path d="M21 12 17 8l-3 2" />
      </>
    ),
    expand: (
      <>
        <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
      </>
    ),
    building: (
      <>
        <path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M14 21V9h4a2 2 0 0 1 2 2v10M7 7h2M7 11h2M7 15h2" />
      </>
    ),
    coins: (
      <>
        <ellipse cx="9" cy="7" rx="6" ry="3" />
        <path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3M15 11c2.8.3 6 1.4 6 3v3c0 1.7-2.7 3-6 3s-6-1.3-6-3" />
      </>
    ),
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths[name ?? 'grid'] ?? paths.grid}
    </svg>
  );
}

/** Native anchor semantics with shared typography, color and control tokens. */
export function LinkButton({
  children,
  className,
  href,
  target,
  rel,
  title,
  intent = 'link',
  onPress,
  ...props
}: Pick<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'target' | 'rel' | 'title' | 'aria-current'> &
  Pick<ButtonProps, 'children' | 'className' | 'intent' | 'onPress' | 'noTextWrap' | 'disabled' | 'aria-label'>) {
  const primary = intent === 'primary';
  return (
    <Text
      render={props.disabled ? 'span' : 'a'}
      {...{ href: props.disabled ? undefined : href, target, rel, title }}
      role={props.disabled ? undefined : 'link'}
      aria-disabled={props.disabled}
      data-marketing-link=""
      className={className}
      onPress={props.disabled ? undefined : onPress}
      aria-label={props['aria-label']}
      aria-current={props['aria-current']}
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      flexDirection="row"
      gap="$sm"
      fontSize="$body"
      fontWeight="600"
      // A bordered or filled control is never underlined, whether or not the host app resets anchors.
      textDecorationLine={intent === 'link' ? undefined : 'none'}
      color={primary ? '$primaryForeground' : intent === 'outline' ? '$color' : '$primary'}
      backgroundColor={primary ? '$primary' : intent === 'outline' ? '$background' : 'transparent'}
      borderWidth={intent === 'outline' ? 1 : 0}
      borderColor={intent === 'outline' ? '$borderColor' : 'transparent'}
      borderRadius="$button"
      paddingHorizontal={intent === 'link' ? 0 : '$lg'}
      paddingVertical={intent === 'link' ? 0 : '$sm'}
    >
      {children}
    </Text>
  );
}

/** CSS Modules position the wrapper; Button continues to own the interactive control. */
export function LayoutButton({ className, intent, children, ...props }: ButtonProps) {
  // noTextWrap renders children as-is; bare strings must sit in an element or Tamagui warns on every render.
  const content = Children.map(children, (child) =>
    typeof child === 'string' || typeof child === 'number' ? <span>{child}</span> : child,
  );
  const control = (
    <Button
      noTextWrap
      minWidth={0}
      paddingHorizontal={0}
      intent={intent ?? (className ? 'ghost' : 'primary')}
      width="100%"
      height={className ? '100%' : '$button'}
      {...(className
        ? ({ color: 'inherit', fontSize: 'inherit', fontWeight: 'inherit', paddingVertical: 0 } as const)
        : {})}
      {...props}
    >
      {content}
    </Button>
  );
  // The wrapper owns padding/border from CSS Modules; a click on that area must still reach the control.
  const pressPadding = (event: MouseEvent<HTMLSpanElement>) => {
    if (event.target === event.currentTarget) (event.currentTarget.firstElementChild as HTMLElement | null)?.click();
  };
  const wrapped = className ? (
    <span className={className} style={{ cursor: props.disabled ? 'not-allowed' : 'pointer' }} onClick={pressPadding}>
      {control}
    </span>
  ) : (
    control
  );
  // A native disabled fieldset preserves browser submission/click semantics on web,
  // including when the underlying cross-platform Button renders aria-disabled only.
  return props.disabled ? (
    <fieldset disabled style={{ display: 'contents', border: 0, padding: 0, margin: 0 }}>
      {wrapped}
    </fieldset>
  ) : (
    wrapped
  );
}

/** Marketing typography uses the public-site font (Inter) without changing other apps. */
export function createMarketingUIConfig() {
  return createUIConfig({
    fontFamily: 'Inter, system-ui, sans-serif',
    color: {
      primary: brandColors.primary,
      foreground: '#23292e',
      muted: '#5a646b',
      pale: '#f5f7fa',
      border: '#e6eaf0',
      surface: '#ffffff',
      success: '#2e7d32',
    },
    darkTheme: {
      primary: brandColors.primary,
      primaryForeground: brandColors.foreground,
      background: '#000000',
      backgroundHover: '#141416',
      backgroundPress: '#141416',
      color: '#ffffff',
      colorHover: '#ffffff',
      colorPress: '#ffffff',
      muted: '#c7c7ce',
      subtle: '#0a0a0a',
      borderColor: '#3a3a3f',
      borderColorHover: '#4a4a50',
      borderColorFocus: brandColors.primary,
      placeholderColor: '#8a8a90',
      cardFooter: '#141416',
    },
  });
}

/** Decorative/editorial roles from the public site's approved palette, scoped by its provider. */
export const marketingThemeVariables: Record<'light' | 'dark', CSSProperties> = {
  light: {
    '--marketing-heading': '#0f172a',
    '--marketing-faint': '#8b949b',
    '--marketing-warning': '#c2410c',
    '--marketing-brand-soft': '#ddeeec',
    '--marketing-brand-subtle': '#eef6f4',
    '--marketing-primary-hover': '#0b6e74',
    '--marketing-border-strong': '#d3dae3',
    '--marketing-on-strong': '#eef3f8',
    '--marketing-on-strong-soft': '#dee9f0b8',
    '--marketing-on-strong-ink': '#0a1f2b',
    '--marketing-panel': 'linear-gradient(160deg, #0b1524 0%, #12233a 70%, #14303c 115%)',
    '--marketing-footer': 'linear-gradient(180deg, #0b1524 0%, #12233a 62%, #14303c 100%)',
    '--marketing-wave': '#0b1524',
    '--marketing-wave-highlight': '#f8fafc33',
  } as CSSProperties,
  dark: {
    '--marketing-heading': '#f8fafc',
    '--marketing-faint': '#8a8a90',
    '--marketing-warning': '#c2410c',
    '--marketing-brand-soft': '#141416',
    '--marketing-brand-subtle': '#0a0a0a',
    '--marketing-primary-hover': '#f0f0fa',
    '--marketing-border-strong': '#4a4a50',
    '--marketing-on-strong': '#ffffff',
    '--marketing-on-strong-soft': '#f0f0fab8',
    '--marketing-on-strong-ink': '#0a1f2b',
    '--marketing-panel': '#0a0a0a',
    '--marketing-footer': '#0a0a0a',
    '--marketing-wave': '#0a0a0a',
    '--marketing-wave-highlight': '#f8fafc24',
  } as CSSProperties,
};
