import { useState } from 'react';
import { Tooltip, XStack, YStack } from 'tamagui';
import { applicationColorCss as color } from '../application-colors';
import { DiAgentMarkShapes } from '../assets/illustrations/diagent.web';
import { Button } from './button';
import { Text } from './typography';

/** DiAgent's four states: watching the PMS, learning it, needing the person, or not connected. */
export type DiAgentStatusTone = 'watching' | 'learning' | 'needs-help' | 'offline';

const RING: Record<DiAgentStatusTone, Parameters<typeof color>[0]> = {
  watching: 'operationsSuccessMutedThemed',
  learning: 'operationsAccentThemed',
  'needs-help': 'desktopWarningBorder',
  offline: 'operationsCardBorderThemed',
};
const DOT: Partial<Record<DiAgentStatusTone, Parameters<typeof color>[0]>> = {
  watching: 'operationsStatusSuccessThemed',
  'needs-help': 'operationsWarningTextThemed',
  offline: 'operationsTextMutedThemed',
};

/**
 * DiAgent's mark in a ring that shows its state (a still ring with a green dot when watching, a turning dashed ring
 * when learning, amber with a count of what waits for the person, grey when not connected). `label` says the state
 * in words: it names the button and shows as its tooltip.
 */
export function DiAgentStatusButton({
  tone,
  count = 0,
  label,
  onPress,
}: {
  tone: DiAgentStatusTone;
  /** What waits for the person; shown on the corner while DiAgent needs help. */
  count?: number;
  label: string;
  onPress(): void;
}) {
  const [open, setOpen] = useState(false);
  const shown = tone === 'needs-help' && count > 0;
  const dot = DOT[tone];
  return (
    <Tooltip open={open} onOpenChange={setOpen} placement="bottom-end" delay={{ open: 150, close: 0 }} offset={6}>
      <Tooltip.Trigger asChild aria-expanded={undefined}>
        <Button intent="ghost" iconOnly flexShrink={0} aria-label={label} onPress={onPress}>
          {/* The corner badge overlaps the ring through a negative margin, inside the button's own box. */}
          <XStack width={44} height={44} alignItems="flex-start">
            <svg
              viewBox="0 0 44 44"
              width={40}
              height={40}
              aria-hidden="true"
              focusable="false"
              style={{ flexShrink: 0, marginTop: 4 }}
            >
              <style>{`
                @keyframes di-agent-turn { to { transform: rotate(360deg); } }
                .di-agent-turn { animation: di-agent-turn 2.4s linear infinite; transform-origin: 22px 22px; }
                @media (prefers-reduced-motion: reduce) { .di-agent-turn { animation: none; } }
              `}</style>
              <circle cx="22" cy="22" r="19" fill={color('operationsInfoSurfaceThemed')} />
              <circle
                className={tone === 'learning' ? 'di-agent-turn' : undefined}
                cx="22"
                cy="22"
                r="19"
                fill="none"
                stroke={color(RING[tone])}
                strokeWidth="2.5"
                strokeDasharray={tone === 'learning' ? '18 8' : undefined}
                strokeLinecap="round"
              />
              <g transform="translate(10 10) scale(.5)">
                <DiAgentMarkShapes />
              </g>
              {dot && (
                <circle cx="36" cy="36" r="5" fill={color(dot)} stroke={color('surfaceWhiteThemed')} strokeWidth="2" />
              )}
            </svg>
            {shown && (
              <YStack
                marginLeft={-16}
                minWidth={18}
                height={18}
                paddingHorizontal={4}
                borderRadius="$circle"
                borderWidth={2}
                borderColor="$background"
                backgroundColor="$feedCount"
                alignItems="center"
                justifyContent="center"
                flexShrink={0}
              >
                <Text color="$surfaceWhiteLiteral" fontSize={10} lineHeight={14} fontWeight="700">
                  {count > 9 ? '9+' : count}
                </Text>
              </YStack>
            )}
          </XStack>
        </Button>
      </Tooltip.Trigger>
      <Tooltip.Content
        paddingHorizontal={10}
        paddingVertical={6}
        borderRadius={8}
        backgroundColor="$color"
        borderWidth={0}
      >
        <Text fontSize={12} color="$background">
          {label}
        </Text>
      </Tooltip.Content>
    </Tooltip>
  );
}
