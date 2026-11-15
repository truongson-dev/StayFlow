import { useState, type ReactNode } from 'react';
import { Button, Calendar, ChevronLeft, ChevronRight, Stack, Text, XStack, useCalendarFormat, useUiText } from '@di/ui';
import { addDays } from '@repo/shared/lib';

const monthStart = (year: number, month: number) =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
const rowsOf = <T,>(items: readonly T[], columns: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / columns) }, (_, index) =>
    items.slice(index * columns, (index + 1) * columns),
  );

/** A mobile calendar directly below its date/count row, with no native modal sheet. */
export function TaskHistoryDatePicker({
  value,
  max,
  locale,
  label,
  formatDate,
  onValueChange,
  trailing,
}: {
  value: string;
  max: string;
  locale: string;
  label: string;
  formatDate: (date: string) => string;
  onValueChange: (date: string) => void;
  trailing: ReactNode;
}) {
  const t = useUiText();
  const calendar = useCalendarFormat(locale);
  const maxYear = Number(max.slice(0, 4));
  const lastYearPage = Math.max(1, maxYear - 11);
  const yearPageFor = (selectedYear: number) => Math.max(1, Math.min(selectedYear - 5, lastYearPage));
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(`${value.slice(0, 7)}-01`);
  const [view, setView] = useState<'days' | 'months' | 'years'>('days');
  const [yearPage, setYearPage] = useState(() => yearPageFor(Number(value.slice(0, 4))));
  const year = Number(month.slice(0, 4));
  const maxMonth = `${max.slice(0, 7)}-01`;
  const weekday = new Date(`${month}T00:00:00Z`).getUTCDay();
  const firstDay = addDays(month, -((weekday + 6) % 7));
  const days = Array.from({ length: 42 }, (_, index) => addDays(firstDay, index));
  const monthName = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  const previousDisabled =
    view === 'years' ? yearPage <= 1 : month === '0001-01-01' || (view === 'months' && year <= 1);
  const nextDisabled =
    view === 'years' ? yearPage >= lastYearPage : view === 'months' ? year >= maxYear : month >= maxMonth;
  const move = (direction: number) => {
    if (view === 'years') setYearPage(Math.max(1, Math.min(lastYearPage, yearPage + direction * 12)));
    else if (view === 'months') setMonth(monthStart(year + direction, 1));
    else {
      const next = new Date(`${month}T00:00:00Z`);
      next.setUTCMonth(next.getUTCMonth() + direction);
      setMonth(next.toISOString().slice(0, 10));
    }
  };
  return (
    <Stack gap={8}>
      <XStack gap={16} alignItems="center" minHeight={44}>
        <Button
          intent="outline"
          flex={1}
          minWidth={0}
          height={44}
          minHeight={44}
          paddingHorizontal={10}
          gap={8}
          borderWidth={1}
          borderColor="$primary"
          backgroundColor={open ? '$operationsInfoSurfaceThemed' : '$surfaceWhiteThemed'}
          justifyContent="flex-start"
          accessibilityLabel={`${label}: ${formatDate(value)}`}
          accessibilityState={{ expanded: open }}
          aria-expanded={open}
          onPress={() => {
            if (!open) {
              setMonth(`${value.slice(0, 7)}-01`);
              setView('days');
              setYearPage(yearPageFor(Number(value.slice(0, 4))));
            }
            setOpen(!open);
          }}
        >
          <Calendar size={16} color="$primary" />
          <Text
            flex={1}
            minWidth={0}
            numberOfLines={1}
            textAlign="left"
            fontSize={14}
            lineHeight={20}
            fontWeight="600"
            color="$mobileTextPrimary"
          >
            {formatDate(value)}
          </Text>
        </Button>
        <XStack gap={8} alignItems="center" flexShrink={0}>
          {trailing}
        </XStack>
      </XStack>
      {open && (
        <Stack
          gap={8}
          padding={12}
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          borderRadius={16}
          backgroundColor="$surfaceWhiteThemed"
          accessibilityLabel={label}
        >
          <XStack gap={8} alignItems="center">
            <Button
              intent="ghost"
              iconOnly
              height={36}
              minHeight={36}
              width={36}
              minWidth={36}
              disabled={previousDisabled}
              accessibilityLabel={view === 'days' ? t('Xem tháng trước') : t('Quay lại')}
              onPress={() => move(-1)}
            >
              <ChevronLeft size={18} color="$primary" />
            </Button>
            <Button
              intent="ghost"
              flex={1}
              minWidth={0}
              height={36}
              minHeight={36}
              paddingHorizontal={4}
              accessibilityLabel={view === 'years' ? t('Quay lại lịch') : t('Chọn năm và tháng')}
              onPress={() => {
                setYearPage(yearPageFor(year));
                setView(view === 'years' ? 'days' : 'years');
              }}
            >
              <Text fontSize={14} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
                {view === 'years'
                  ? `${yearPage} – ${Math.min(maxYear, yearPage + 11)}`
                  : view === 'months'
                    ? year
                    : calendar.monthYear(month)}
              </Text>
            </Button>
            <Button
              intent="ghost"
              iconOnly
              height={36}
              minHeight={36}
              width={36}
              minWidth={36}
              disabled={nextDisabled}
              accessibilityLabel={view === 'days' ? t('Xem tháng sau') : t('Tiếp theo')}
              onPress={() => move(1)}
            >
              <ChevronRight size={18} color="$primary" />
            </Button>
          </XStack>
          {view === 'days' ? (
            <>
              <XStack gap={2}>
                {days.slice(0, 7).map((day) => (
                  <Text
                    key={day}
                    flex={1}
                    textAlign="center"
                    fontSize={12}
                    lineHeight={18}
                    color="$mobileTextSecondary"
                  >
                    {calendar.weekday(day)}
                  </Text>
                ))}
              </XStack>
              {rowsOf(days, 7).map((week) => (
                <XStack key={week[0]} gap={2}>
                  {week.map((day) => (
                    <Button
                      key={day}
                      intent="ghost"
                      flex={1}
                      minWidth={0}
                      height={40}
                      minHeight={40}
                      padding={0}
                      borderRadius="$circle"
                      borderWidth={1}
                      borderColor={day === value || day === max ? '$primary' : 'transparent'}
                      backgroundColor={day === value ? '$primary' : 'transparent'}
                      disabled={day > max || day < '0001-01-01'}
                      accessibilityLabel={calendar.full(day)}
                      accessibilityState={{ selected: day === value, disabled: day > max || day < '0001-01-01' }}
                      onPress={() => {
                        onValueChange(day);
                        setOpen(false);
                      }}
                    >
                      <Text
                        fontSize={14}
                        lineHeight={20}
                        fontWeight={day === value ? 'bold' : '500'}
                        color={
                          day === value
                            ? '$primaryForeground'
                            : day.slice(0, 7) === month.slice(0, 7)
                              ? '$mobileTextPrimary'
                              : '$mobileTextSecondary'
                        }
                      >
                        {Number(day.slice(8, 10))}
                      </Text>
                    </Button>
                  ))}
                </XStack>
              ))}
            </>
          ) : (
            rowsOf(
              Array.from({ length: 12 }, (_, index) => (view === 'years' ? yearPage + index : index + 1)),
              3,
            ).map((row) => (
              <XStack key={row[0]} gap={6}>
                {row.map((option) => (
                  <Button
                    key={option}
                    intent="ghost"
                    flex={1}
                    minWidth={0}
                    height={40}
                    minHeight={40}
                    paddingHorizontal={4}
                    disabled={view === 'years' ? option > maxYear : monthStart(year, option) > maxMonth}
                    onPress={() => {
                      if (view === 'years') {
                        setMonth(monthStart(option, 1));
                        setView('months');
                      } else {
                        setMonth(monthStart(year, option));
                        setView('days');
                      }
                    }}
                  >
                    <Text fontSize={14} lineHeight={20} color="$mobileTextPrimary">
                      {view === 'years' ? option : monthName.format(new Date(`${monthStart(year, option)}T00:00:00Z`))}
                    </Text>
                  </Button>
                ))}
              </XStack>
            ))
          )}
        </Stack>
      )}
    </Stack>
  );
}
