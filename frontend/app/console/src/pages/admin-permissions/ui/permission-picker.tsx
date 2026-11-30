import { adminPermissionLabel, adminPermissionGroupLabel } from '@repo/entities/admin-access';
import type { AdminPermission } from '@repo/entities/admin-access';
import { Checkbox, Text, XStack, YStack } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';

export function PermissionPicker({
  catalog,
  value,
  onChange,
  disabled = false,
}: {
  catalog: AdminPermission[];
  value: string[];
  onChange: (codes: string[]) => void;
  disabled?: boolean;
}) {
  const { t } = useConsoleText();
  const groups = [...new Set(catalog.filter((p) => p.active).map((p) => p.domainCode))];
  return (
    <YStack gap={24}>
      {groups.map((group) => (
        <YStack key={group} gap={12}>
          <Text fontWeight="600">{adminPermissionGroupLabel(group, t)}</Text>
          <XStack gap={16} flexWrap="wrap">
            {catalog
              .filter((p) => p.active && p.domainCode === group)
              .map((p) => (
                <XStack key={p.code} gap={12} alignItems="center" width={280} maxWidth="100%">
                  <Checkbox
                    aria-label={adminPermissionLabel(p.code, t, p.name)}
                    checked={value.includes(p.code)}
                    disabled={disabled}
                    onCheckedChange={(checked) =>
                      onChange(checked ? [...value, p.code] : value.filter((c) => c !== p.code))
                    }
                  />
                  <YStack flex={1} gap={4}>
                    <Text fontSize={14}>{adminPermissionLabel(p.code, t, p.name)}</Text>
                    {p.description && (
                      <Text muted fontSize={12}>
                        {t(p.description)}
                      </Text>
                    )}
                  </YStack>
                </XStack>
              ))}
          </XStack>
        </YStack>
      ))}
    </YStack>
  );
}
