import { useState } from 'react';
import { DateTimeRangePicker, Tabs, Text, YStack } from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import { defaultAnalyticsRange, type AnalyticsRange } from '@repo/entities/report';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { paymentMethodLabels, useHotelToday } from '@/shared/lib';
import type { AnalyticsFormat } from '../model/analytics-copy';
import { rangeTriggerText, spanText } from '../model/analytics-range-copy';
import { fromPickerRange, rangePresets, toPickerRange } from '../model/analytics-range-picker';
import { useRangeRefused } from '../model/use-range-refused';
import { CashAnalyticsPanel } from './cash-analytics-panel';
import { DemandAnalyticsPanel } from './demand-analytics-panel';
import { GuestAnalyticsPanel } from './guest-analytics-panel';
import styles from './hotel-analytics.module.css';

type AnalyticsTab = 'guests' | 'cash' | 'demand';

/**
 * Guests, cash flow and demand of one hotel over a range of dates and times of its own picking, which opens on its last
 * ninety days; each figure is set against the range of the same length right before it, which the response names. Every figure and every
 * sentence is the backend's own result, and what a range may be is the backend's rule: the page only words and draws
 * it. `nativePms` is false until the hotel's PMS mode is known and stays false for a hotel on another PMS: it has no
 * cash book in StayFlow, so its cash tab is not offered.
 */
export function HotelAnalyticsPage({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  nativePms,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  nativePms: boolean;
}) {
  const { t, intl } = useConsoleText();
  const today = useHotelToday(timeZone);
  const [tab, setTab] = useState<AnalyticsTab>('guests');
  // Nothing picked yet means the opening range, which follows the hotel's today as the day turns over.
  const [picked, setPicked] = useState<AnalyticsRange | null>(null);
  const range = picked ?? defaultAnalyticsRange(today);
  const tabs = [
    { value: 'guests' as const, label: t('Khách') },
    ...(nativePms ? [{ value: 'cash' as const, label: t('Dòng tiền') }] : []),
    { value: 'demand' as const, label: t('Nhu cầu') },
  ];
  const activeTab = tabs.find((item) => item.value === tab)?.value ?? 'guests';
  // Demand is counted per date, so its figures take no times: they are shown but cannot be edited.
  const perDate = activeTab === 'demand';
  const deps = { client, sessionScope, accommodationId };
  const refused = useRangeRefused(deps, activeTab, range, timeZone);
  const format: AnalyticsFormat = {
    t,
    intl,
    money: (amount) => formatMoney(amount, intl),
    methods: paymentMethodLabels,
  };
  const panel = { deps, range, timeZone, format };
  return (
    <YStack gap={16} minWidth={0}>
      <div className={styles.head}>
        <div className={styles.tabs}>
          <Tabs items={tabs} value={activeTab} onChange={(value) => setTab(value as AnalyticsTab)} />
        </div>
        <div className={styles.period}>
          <DateTimeRangePicker
            label={t('Khoảng thời gian')}
            text={rangeTriggerText(range, intl, !perDate)}
            value={toPickerRange(range)}
            onApply={(value) => setPicked(fromPickerRange(value))}
            presets={rangePresets(today, t)}
            timesDisabled={perDate}
            timeNote={perDate ? t('Nhu cầu tính theo đêm nên không chọn giờ.') : undefined}
            max={today}
            invalid={refused}
          />
        </div>
      </div>
      {/* The comparison line of Khách and Dòng tiền comes with their response; Nhu cầu has none to show. */}
      {perDate && (
        <Text muted fontSize={13}>
          {t('Nhu cầu tính theo đêm: {0}', spanText(range, range.endDate, intl))}
        </Text>
      )}
      {/* Keyed by scope, range and tab so a hotel or range change never shows the previous one's figures. */}
      <YStack
        gap={16}
        minWidth={0}
        key={`${sessionScope}:${accommodationId}:${range.startDate}T${range.startTime}:${range.endDate}T${range.endTime}:${activeTab}`}
      >
        {activeTab === 'guests' && <GuestAnalyticsPanel {...panel} />}
        {activeTab === 'cash' && <CashAnalyticsPanel {...panel} />}
        {activeTab === 'demand' && <DemandAnalyticsPanel {...panel} />}
      </YStack>
    </YStack>
  );
}
