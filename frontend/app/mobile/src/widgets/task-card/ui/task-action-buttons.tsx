import { useMemo } from 'react';
import {
  Button,
  CheckCircle,
  Pause,
  Play,
  Stack,
  SvgAsset,
  Text,
  XStack,
  useApplicationColor,
  type IconProps,
  type SvgAssetSource,
} from '../../../shared/mobile-ui';

export type TaskActionKind = 'claim' | 'assign' | 'release' | 'complete' | 'defer' | 'resume';
export type TaskActionItem = {
  kind: TaskActionKind;
  label: string;
  disabled?: boolean;
  onPress?: () => void;
  hasPopup?: 'dialog';
  expanded?: boolean;
};

const priority: readonly TaskActionKind[] = ['complete', 'claim', 'resume', 'defer', 'assign', 'release'];
const paths = {
  claim:
    '<path d="M18 11V7a2 2 0 0 0-4 0v1"/><path d="M14 10V5a2 2 0 0 0-4 0v2"/><path d="M10 10.5V7a2 2 0 0 0-4 0v9"/><path d="M18 8a2 2 0 0 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-1-6-2.5l-4-4a2 2 0 0 1 2.8-2.8L6 15"/>',
  assign: '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a7 7 0 0 1 14 0v2M19 8v6m-3-3h6"/>',
  release: '<path d="m9 14-5-5 5-5M4 9h12a4 4 0 0 1 4 4v7"/>',
};

/** Mobile action geometry and theme colours; callers retain eligibility and handlers. */
export function TaskActionButtons({ actions }: { actions: readonly TaskActionItem[] }) {
  if (!actions.length) return null;
  const primary = priority.map((kind) => actions.find((action) => action.kind === kind)).find(Boolean)!;
  const secondary =
    actions.find((action) => action.kind === 'release' && action !== primary) ??
    actions.find((action) => action !== primary);
  const extra = actions.filter((action) => action !== primary && action !== secondary);
  const rows = [...extra.map((action) => [action]), secondary ? [secondary, primary] : [primary]];
  return (
    <Stack gap={10}>
      {rows.map((row) => (
        <XStack key={row[0]!.kind} gap={10} alignItems="stretch">
          {row.map((action) => {
            const filled = actions.length === 1 || action === primary;
            const assignment = action.kind === 'assign';
            const color = filled ? '$primaryForeground' : assignment ? '$primary' : '$mobileTextSecondary';
            return (
              <Button
                key={action.kind}
                intent={filled ? 'primary' : 'outline'}
                flex={filled && row.length > 1 ? 1.8 : 1}
                minWidth={0}
                height="auto"
                minHeight={50}
                paddingHorizontal={10}
                paddingVertical={12}
                gap={6}
                borderRadius={16}
                borderWidth={1}
                borderColor={filled ? '$primary' : assignment ? '$mobileBorderSelected' : '$operationsBorderThemed'}
                backgroundColor={
                  filled ? '$primary' : assignment ? '$operationsInfoSurfaceThemed' : '$surfaceWhiteThemed'
                }
                disabled={action.disabled || !action.onPress}
                disabledStyle={{ opacity: 0.5 }}
                aria-label={action.label}
                aria-haspopup={action.hasPopup}
                aria-expanded={action.hasPopup ? action.expanded : undefined}
                onPress={action.onPress}
              >
                <Stack width={20} height={20} flexShrink={0} alignItems="center" justifyContent="center">
                  <TaskActionIcon
                    kind={action.kind}
                    color={filled ? 'primaryForeground' : assignment ? 'primary' : 'mobileTextSecondary'}
                  />
                </Stack>
                <Text
                  flexShrink={1}
                  minWidth={0}
                  fontSize={14}
                  lineHeight={20}
                  fontWeight="bold"
                  textAlign="center"
                  color={color}
                >
                  {action.label}
                </Text>
              </Button>
            );
          })}
        </XStack>
      ))}
    </Stack>
  );
}

/** The timeline keeps its existing warning colour and circle around the shared return glyph. */
export function TaskReleaseIcon({ size = 13, strokeWidth = 1.6 }: IconProps) {
  return (
    <TaskActionIcon
      kind="release"
      color="actionWarningTextThemed"
      size={typeof size === 'number' ? size : 13}
      strokeWidth={strokeWidth}
    />
  );
}

function TaskActionIcon({
  kind,
  color: token,
  size = 18,
  strokeWidth = 1.7,
}: {
  kind: TaskActionKind;
  color: 'primaryForeground' | 'primary' | 'mobileTextSecondary' | 'actionWarningTextThemed';
  size?: number;
  strokeWidth?: number;
}) {
  const color = useApplicationColor(
    token === 'primaryForeground' ? 'surfaceWhiteLiteral' : token === 'primary' ? 'mobileActionFocus' : token,
  );
  const asset = useMemo<SvgAssetSource>(() => {
    const path = kind === 'claim' || kind === 'assign' || kind === 'release' ? paths[kind] : '';
    const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
    return {
      xml,
      width: 24,
      height: 24,
      get uri() {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
      },
    };
  }, [kind, color, strokeWidth]);
  if (kind === 'complete') return <CheckCircle size={20} color={`$${token}`} />;
  if (kind === 'defer') return <Pause size={18} color={`$${token}`} />;
  if (kind === 'resume') return <Play size={18} color={`$${token}`} />;
  return <SvgAsset asset={asset} width={size} height={size} />;
}
