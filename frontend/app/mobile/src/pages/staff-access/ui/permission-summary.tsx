import { Badge, Button, Disclosure, Stack, Text, XStack, useUiText } from '../../../shared/mobile-ui';
import { groupPermissionsByResource, permissionLabel, permissionPresentation } from '@repo/entities/access';
import { useMobileText } from '../../../shared/lib';

/** Page-owned permission copy; shared DiUI owns rows, disclosure and action geometry. */
export function PermissionSummary({
  codes,
  emptyMessage,
  canRemove,
  onRemove,
}: {
  codes: readonly string[];
  emptyMessage: string;
  canRemove?: (code: string) => boolean;
  onRemove?: (code: string) => void;
}) {
  const { t } = useMobileText();
  const uiText = useUiText();
  const groups = groupPermissionsByResource(codes.map((code) => ({ code })));
  if (!codes.length)
    return (
      <Text fontSize={14} color="$muted">
        {emptyMessage}
      </Text>
    );
  return (
    <Stack gap={8}>
      {groups.map(({ resource, members }) => {
        const title = uiText(resource);
        const actions = members.map(({ code }) => uiText(permissionPresentation(code).action)).join(' · ');
        return onRemove ? (
          <Disclosure key={resource} appearance="unboxed" title={title} subtitle={actions}>
            {members.map(({ code }) => (
              <XStack key={code} gap={8} alignItems="center">
                <Text flex={1} fontSize={14}>
                  {uiText(permissionPresentation(code).action)}
                </Text>
                <Button
                  intent="ghost"
                  disabled={!canRemove?.(code)}
                  accessibilityLabel={t('Gỡ quyền {0}', permissionLabel(code, uiText))}
                  onPress={() => onRemove(code)}
                >
                  {t('Gỡ')}
                </Button>
              </XStack>
            ))}
          </Disclosure>
        ) : (
          <Stack key={resource} gap={4} paddingVertical={4}>
            <Text fontSize={14} lineHeight={20} fontWeight="600">
              {title}
            </Text>
            <XStack flexWrap="wrap" gap={6}>
              {members.map(({ code }) => (
                <Badge key={code} fontSize={12}>
                  {uiText(permissionPresentation(code).action)}
                </Badge>
              ))}
            </XStack>
          </Stack>
        );
      })}
    </Stack>
  );
}
