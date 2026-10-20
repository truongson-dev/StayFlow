import { useRef, type ReactNode } from 'react';
import { XStack, YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import { ArrowRight, Info, Paperclip } from '../icons';
import styles from './console-patterns.module.css';
import { useUiText } from '../i18n/use-ui-text';

export function ConsoleSurface({ children, padding = 24 }: { children: ReactNode; padding?: number }) {
  return (
    <YStack
      padding={padding}
      gap={24}
      borderWidth={1}
      borderColor="$borderColor"
      borderRadius={12}
      backgroundColor="$background"
      minWidth={0}
    >
      {children}
    </YStack>
  );
}
export function StepSidebar({
  steps,
  step,
  onChange,
}: {
  steps: readonly { title: string; description: string }[];
  step: number;
  onChange: (step: number) => void;
}) {
  const t = useUiText();
  return (
    <aside className={styles.steps} aria-label={t('Các bước tạo khách sạn')}>
      {steps.map((item, index) => (
        <div key={item.title} className={styles.step}>
          <div className={styles.stepMarker}>
            <Button
              aria-current={step === index + 1 ? 'step' : undefined}
              aria-label={t('Bước {0}: {1}', index + 1, item.title)}
              disabled={index + 1 > step}
              intent={step === index + 1 ? 'primary' : 'outline'}
              width={48}
              minWidth={48}
              height={48}
              borderRadius={24}
              padding={0}
              fontSize={18}
              disabledStyle={{ opacity: 1 }}
              onPress={() => onChange(index + 1)}
            >
              {String(index + 1).padStart(2, '0')}
            </Button>
            {index < steps.length - 1 && <span className={styles.stepLine} aria-hidden="true" />}
          </div>
          <YStack gap={8} paddingTop={10}>
            <Text fontSize={16} fontWeight="600">
              {item.title}
            </Text>
            <Text muted fontSize={14} lineHeight={22}>
              {item.description}
            </Text>
          </YStack>
        </div>
      ))}
      <InfoStrip>{t('Thông tin có thể được cập nhật sau khi tạo.')}</InfoStrip>
    </aside>
  );
}
export function WizardLayout({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.wizard}>
      {sidebar}
      <div className={styles.wizardBody}>{children}</div>
    </div>
  );
}
export function InfoStrip({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  return (
    <XStack
      alignItems="flex-start"
      gap={compact ? 8 : 12}
      backgroundColor="$subtle"
      padding={compact ? 10 : 16}
      borderRadius={8}
    >
      <Info size={compact ? 16 : 20} color="$primary" />
      <Text muted fontSize={compact ? 12 : 14} lineHeight={compact ? 18 : 22} flex={1}>
        {children}
      </Text>
    </XStack>
  );
}
export function FilePickerButton({
  disabled,
  accept,
  onFiles,
}: {
  disabled?: boolean;
  accept: string;
  onFiles: (files: FileList | null) => void;
}) {
  const t = useUiText();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button intent="ghost" disabled={disabled} onPress={() => ref.current?.click()}>
        <Paperclip color="$actionTextThemed" />
        {t('Đính kèm')}
      </Button>
      <input
        ref={ref}
        type="file"
        multiple
        accept={accept}
        hidden
        disabled={disabled}
        onChange={(e) => {
          onFiles(e.currentTarget.files);
          e.currentTarget.value = '';
        }}
      />
    </>
  );
}
export { ArrowRight };
