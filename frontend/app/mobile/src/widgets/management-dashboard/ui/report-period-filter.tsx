import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  Check,
  ChevronDown,
  ChevronRight,
  DateRangePicker,
  FieldGroup,
  Form,
  Stack,
  Text,
  useApplicationColor,
  X,
  XStack,
  useForm,
} from '../../../shared/mobile-ui';
import { reportPeriodFieldErrors } from '@repo/features/export-report';
import { formatBusinessDate, translateFieldErrors } from '@repo/shared/lib';
import { markText, useMobileText } from '../../../shared/lib';
import { inferredPreset, presetRange, type ReportPeriodPreset, type ReportPeriodSelection } from './report-period';

export type { ReportPeriodSelection } from './report-period';

const presetLabels: Record<ReportPeriodPreset, string> = {
  today: markText('Hôm nay'),
  yesterday: markText('Hôm qua'),
  last7: markText('7 ngày qua'),
  last30: markText('30 ngày'),
  thisMonth: markText('Tháng này'),
  lastMonth: markText('Tháng trước'),
  custom: markText('Tuỳ chọn'),
};

export const defaultDashboardPeriodPresets: readonly ReportPeriodPreset[] = [
  'last7',
  'thisMonth',
  'lastMonth',
  'custom',
];

/** Mobile-first report period control. Presets apply immediately; a custom range is committed only on Apply. */
export function ReportPeriodFilter({
  today,
  value: selection,
  onChange,
  compact = false,
  options = defaultDashboardPeriodPresets,
}: {
  today: string;
  value: ReportPeriodSelection;
  onChange: (value: ReportPeriodSelection) => void;
  compact?: boolean;
  options?: readonly ReportPeriodPreset[];
}) {
  const { t, message, dateLocale } = useMobileText();
  const modalSurface = useApplicationColor('surfaceWhiteThemed');
  const { bottom: safeBottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [draftRange, setDraftRange] = useState(selection.range);
  const [pendingRange, setPendingRange] = useState(false);
  const selectedPreset = inferredPreset(today, selection);
  const form = useForm({
    errors: translateFieldErrors(reportPeriodFieldErrors(draftRange, today), message),
    order: ['range'],
  });
  const withYear = selection.range.start.slice(0, 4) !== today.slice(0, 4);
  const label =
    selectedPreset === 'custom'
      ? `${formatBusinessDate(selection.range.start, dateLocale, withYear)} – ${formatBusinessDate(
          selection.range.end,
          dateLocale,
          withYear,
        )}`
      : t(presetLabels[selectedPreset]);

  const close = () => {
    setOpen(false);
    setCustomOpen(false);
    setPendingRange(false);
  };

  return (
    <>
      <Button
        intent="outline"
        compactAction
        height={compact ? 36 : 44}
        minHeight={compact ? 36 : 44}
        borderRadius={compact ? 18 : 22}
        paddingHorizontal={compact ? 10 : 14}
        backgroundColor="$surfaceWhiteThemed"
        borderColor="$mobileBorderMuted"
        aria-label={t('Thời gian báo cáo')}
        onPress={() => {
          setDraftRange(selection.range);
          setCustomOpen(false);
          setPendingRange(false);
          form.reset();
          setOpen(true);
        }}
      >
        <Text
          numberOfLines={1}
          fontSize={compact ? 12 : 13}
          lineHeight={compact ? 17 : 18}
          fontWeight="600"
          color="$mobileTextPrimary"
        >
          {label}
        </Text>
        <ChevronDown size={compact ? 14 : 16} color="$mobileActionLink" />
      </Button>

      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.backdrop}
            accessibilityRole="button"
            accessibilityLabel={t('Đóng')}
            onPress={close}
          />
          <View style={[styles.sheetRoot, { backgroundColor: modalSurface }]}>
            <Stack
              maxHeight="92%"
              backgroundColor="$surfaceWhiteThemed"
              borderTopLeftRadius={28}
              borderTopRightRadius={28}
              overflow="hidden"
              accessibilityViewIsModal
            >
              <Stack
                alignSelf="center"
                width={42}
                height={5}
                borderRadius={3}
                backgroundColor="$mobileBorderMuted"
                marginTop={10}
              />
              <XStack minHeight={58} paddingHorizontal={20} alignItems="center" gap={12}>
                <Text
                  flex={1}
                  accessibilityRole="header"
                  fontSize={18}
                  lineHeight={24}
                  fontWeight="700"
                  color="$mobileTextPrimary"
                >
                  {customOpen ? t('Tuỳ chọn thời gian') : t('Chọn thời gian')}
                </Text>
                <Button intent="ghost" compactIcon aria-label={t('Đóng')} onPress={close}>
                  <X size={20} color="$mobileTextSecondary" />
                </Button>
              </XStack>

              <ScrollView
                contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(20, safeBottom + 12) }]}
                showsVerticalScrollIndicator={false}
              >
                {!customOpen ? (
                  <Stack>
                    {options.map((preset, index) => {
                      const selected = preset === selectedPreset;
                      return (
                        <XStack
                          key={preset}
                          minHeight={56}
                          alignItems="center"
                          gap={12}
                          borderBottomWidth={index === options.length - 1 ? 0 : 0.5}
                          borderColor="$mobileBorderMuted"
                          role="button"
                          accessibilityState={{ selected }}
                          pressStyle={{ opacity: 0.65 }}
                          onPress={() => {
                            if (preset === 'custom') {
                              setDraftRange(selection.range);
                              form.reset();
                              setCustomOpen(true);
                              return;
                            }
                            const range = presetRange(today, preset);
                            onChange({ mode: range.start === range.end ? 'day' : 'range', range, preset });
                            close();
                          }}
                        >
                          <Text
                            flex={1}
                            fontSize={16}
                            lineHeight={22}
                            fontWeight={selected ? '600' : '400'}
                            color="$mobileTextPrimary"
                          >
                            {t(presetLabels[preset])}
                          </Text>
                          {selected ? (
                            <Check size={20} color="$mobileActionLink" strokeWidth={2.5} />
                          ) : (
                            <ChevronRight size={18} color="$mobileTextHint" />
                          )}
                        </XStack>
                      );
                    })}
                  </Stack>
                ) : (
                  <Form
                    form={form}
                    onSubmit={() => {
                      onChange({
                        mode: draftRange.start === draftRange.end ? 'day' : 'range',
                        range: draftRange,
                        preset: 'custom',
                      });
                      close();
                    }}
                  >
                    <Stack gap={14} paddingBottom={4}>
                      <FieldGroup name="range" label={t('Khoảng ngày')}>
                        <DateRangePicker
                          label={t('Khoảng ngày')}
                          value={draftRange}
                          max={today}
                          allowSameDay
                          locale={dateLocale}
                          onValueChange={setDraftRange}
                          onSelectionPendingChange={setPendingRange}
                          guidedSelection={{
                            startPrompt: t('Chọn ngày bắt đầu'),
                            endPrompt: t('Chọn ngày kết thúc'),
                            completePrompt: t('Khoảng ngày đã chọn'),
                          }}
                          selectionLabels={{
                            start: t('Ngày bắt đầu'),
                            end: t('Ngày kết thúc'),
                            reset: t('Đặt lại'),
                          }}
                        />
                      </FieldGroup>
                      <XStack gap={10} paddingTop={4}>
                        <Button flex={1} intent="outline" onPress={() => setCustomOpen(false)}>
                          {t('Quay lại')}
                        </Button>
                        <Form.Submit flex={1} disabled={pendingRange}>
                          {t('Áp dụng')}
                        </Form.Submit>
                      </XStack>
                    </Stack>
                  </Form>
                )}
              </ScrollView>
            </Stack>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(5, 18, 42, 0.28)',
  },
  sheetRoot: { width: '100%' },
  scrollContent: { paddingHorizontal: 20 },
});
