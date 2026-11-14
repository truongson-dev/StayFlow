import { useState } from 'react';
import { Button, Input, Search, X, XStack } from '@di/ui';
import { useMobileText } from '../../../shared/lib';

/** Debt search with matching native input and icon alignment before and during editing. */
export function DebtSearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useMobileText();
  const [focused, setFocused] = useState(false);
  const label = t('Tìm tên hoặc mã công nợ…');
  return (
    <XStack minHeight={44} alignItems="center">
      <XStack
        flex={1}
        minWidth={0}
        minHeight={40}
        paddingHorizontal={12}
        gap={6}
        alignItems="center"
        borderWidth={1}
        borderColor={focused ? '$primary' : '$operationsInputBorderThemed'}
        borderRadius="$circle"
        backgroundColor="$surfaceWhiteThemed"
      >
        <Search size={16} color="$operationsTextMutedThemed" />
        <Input
          appearance="embedded"
          flex={1}
          minWidth={0}
          paddingHorizontal={0}
          paddingVertical={0}
          fontSize={14}
          lineHeight={20}
          fontWeight="400"
          includeFontPadding={false}
          textAlignVertical="center"
          autoCapitalize="none"
          autoCorrect={false}
          multiline={false}
          returnKeyType="search"
          accessibilityLabel={label}
          placeholder={label}
          value={value}
          onChangeText={onChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {value.length > 0 && (
          <Button intent="ghost" iconOnly accessibilityLabel={t('Xóa tìm kiếm')} onPress={() => onChange('')}>
            <X size={14} color="$operationsTextMutedThemed" />
          </Button>
        )}
      </XStack>
    </XStack>
  );
}
