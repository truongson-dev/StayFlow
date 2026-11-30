import { useRef, useState, useSyncExternalStore } from 'react';
import { InteractionRow, Text, XStack, YStack, ChevronRight } from '@di/ui';
import { OptionDialog } from '@di/ui/option-dialog.web';
import { isLocale, localeLabels, locales } from '@repo/shared/i18n';
import { translateUi, useUiLanguage, useNavigationState, type NavigationReporter } from '@/shared/lib';
import {
  getDisplayMode,
  subscribeDisplayMode,
  setDisplayMode,
  supportsFloatingDisplay,
  getAppearanceTheme,
  setAppearanceTheme,
  subscribeAppearanceTheme,
  setUiLanguage,
} from '@/shared/platform';
import { OperationError } from '@/widgets/operation-feedback';

type Preference = 'theme' | 'language' | 'display';
export function DisplayPreferencesPage({ onNavigationState }: { onNavigationState?: NavigationReporter }) {
  const language = useUiLanguage();
  const theme = useSyncExternalStore(subscribeAppearanceTheme, getAppearanceTheme);
  const display = useSyncExternalStore(subscribeDisplayMode, getDisplayMode);
  const [selected, setSelected] = useState<Preference | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState<unknown>(null);
  useNavigationState(false, busy, onNavigationState);
  const rows = [
    {
      id: 'theme' as const,
      label: translateUi('Giao diện'),
      value: theme,
      options: [
        { value: 'light', label: translateUi('Sáng') },
        { value: 'dark', label: translateUi('Tối') },
      ],
    },
    {
      id: 'language' as const,
      label: translateUi('Ngôn ngữ'),
      value: language,
      options: locales.map((value) => ({ value, label: localeLabels[value] })),
    },
    {
      id: 'display' as const,
      label: translateUi('Chế độ hiển thị'),
      value: display,
      options: [
        { value: 'sidebar', label: translateUi('Thanh bên') },
        { value: 'float', label: translateUi('Cửa sổ nổi'), disabled: !supportsFloatingDisplay() },
      ],
    },
  ];
  const current = rows.find((row) => row.id === selected);
  async function choose(value: string) {
    if (!selected || lock.current) return;
    const preference = selected;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      if (preference === 'theme' && (value === 'light' || value === 'dark')) setAppearanceTheme(value);
      if (preference === 'language' && isLocale(value)) setUiLanguage(value);
      if (preference === 'display' && (value === 'sidebar' || value === 'float')) {
        // The destination surface owns its own runtime and restores the saved session.
        setSelected(null);
        await setDisplayMode(value);
      }
      setSelected(null);
    } catch (failure) {
      setError(failure);
      setSelected(preference);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <YStack gap={8} flexGrow={1}>
      {rows.map((row) => (
        <InteractionRow
          key={row.id}
          minHeight={64}
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          borderRadius={12}
          backgroundColor="$surfaceWhiteThemed"
          disabled={busy}
          aria-haspopup="dialog"
          aria-label={row.label}
          onPress={() => {
            setError(null);
            setSelected(row.id);
          }}
        >
          <XStack width="100%" gap={12} alignItems="center">
            <Text flex={1} minWidth={0} fontSize={15} fontWeight="600" textAlign="left">
              {row.label}
            </Text>
            <Text flexShrink={1} fontSize={14} color="$operationsTextMutedThemed" textAlign="right">
              {row.options.find((option) => option.value === row.value)?.label}
            </Text>
            <ChevronRight size={18} color="$operationsTextMutedThemed" />
          </XStack>
        </InteractionRow>
      ))}
      {busy && <Text role="status">{translateUi('Đang cập nhật…')}</Text>}
      {current && (
        <OptionDialog
          title={current.label}
          value={current.value}
          options={current.options}
          closeLabel={translateUi('Đóng')}
          onSelect={(value) => {
            void choose(value);
          }}
          onClose={() => setSelected(null)}
        >
          {selected === 'display' && !supportsFloatingDisplay() && (
            <Text fontSize={12} muted>
              {translateUi('Trình duyệt chưa hỗ trợ cửa sổ nổi.')}
            </Text>
          )}
          <OperationError error={error} />
        </OptionDialog>
      )}
    </YStack>
  );
}
