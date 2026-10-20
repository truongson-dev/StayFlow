import { useMemo, useRef, useState, type ReactNode, type ReactElement } from 'react';
import { isWeb, ScrollView, Tooltip, XStack, YStack } from 'tamagui';
import { useApplicationColor } from '../application-color';
import { useUiText } from '../i18n';
import { addDays, todayIsoDate, weekdayOf, type IsoDate } from '../lib/calendar';
import { tapeLanes, type TapeBlock } from '../lib/tape-chart-layout';
import { Button } from './button';
import { useCalendarFormat } from './calendar-grid';
import { ChevronDown, ChevronRight } from '../icons';
import { TapeChartViewport } from './tape-chart-viewport';
import type { TapeViewportRow } from './tape-chart-viewport.types';
import { ChartLegendItem } from './chart-legend';
import { Text } from './typography';

import { tapeChartColors as toneColors, type TapeChartTone } from './tape-chart-colors';

export type { TapeChartTone } from './tape-chart-colors';

export interface TapeChartSegment {
  id: string;
  /** Main text, such as the guest name. */
  label: string;
  /** Secondary text, such as the booking code. */
  detail?: string;
  /** Caller-formatted aggregate quantity, kept visible even on compact/narrow bars. */
  badge?: string;
  /** Important notice retained even when compact bars hide secondary text. */
  attention?: string;
  /**
   * R7-11: what a one-day bar, too narrow for `label` and `detail`, shows instead, such as "Đ.T. Hà" and "#0074". The
   * full label and detail stay in the tooltip and the accessible name.
   */
  shortLabel?: string;
  shortDetail?: string;
  /** Shown with the label in the tooltip and the accessible name, such as whose name the label is. */
  note?: string;
  /** The label stands in for a missing name, such as "no guest name"; it is drawn muted. */
  unnamed?: boolean;
  /** Occupancy without an available destination stays readable, without a button that does nothing. */
  readOnly?: boolean;
  /** ISO civil dates; the stay covers the nights from check-in up to, not including, check-out. */
  checkIn: IsoDate;
  checkOut: IsoDate;
  tone: TapeChartTone;
  /** No end is known yet (an out-of-order block still open); the bar runs past the window and reads "from". */
  openEnded?: boolean;
}

/** R5-20: a stretch a room cannot be sold (out of order), drawn on its lane above the stays. */
export interface TapeChartRoomBlock {
  /** First blocked day. */
  from: IsoDate;
  /** First day back in service; omitted while no end is known. */
  to?: IsoDate;
  /** Defaults to the label of the `blocked` tone. */
  label?: string;
  /** Such as the reason. */
  detail?: string;
}

export interface TapeChartRoomGroup {
  id: string;
  label: string;
  roomIds: readonly string[];
  collapsed: boolean;
}

export interface TapeChartRoom {
  id: string;
  code: string;
  /** Room type shown under the code. */
  typeLabel?: string;
  segments: readonly TapeChartSegment[];
  outOfOrder?: readonly TapeChartRoomBlock[];
}

export interface TapeChartProps {
  /** Accessible name of the chart. */
  label: string;
  /** First visible day. */
  from: IsoDate;
  /** Number of visible days; columns scroll horizontally when they do not fit. */
  days: number;
  rooms: readonly TapeChartRoom[];
  /** Stays without a room; shown as their own group when not empty. */
  unassigned?: readonly TapeChartSegment[];
  unassignedLabel?: string;
  roomColumnLabel?: string;
  /** What each tone is called in the legend, tooltips and accessible names, in the caller's language. */
  toneLabels: Readonly<Record<TapeChartTone, string>>;
  /** `roomId` is `null` for an unassigned stay. */
  onSegmentPress?: (segment: TapeChartSegment, roomId: string | null) => void;
  /** Empty day of a room. */
  onCellPress?: (roomId: string, date: IsoDate) => void;
  /** Highlighted column; defaults to the device's current day. */
  today?: IsoDate;
  locale?: string;
  /** Narrowest day column; days share any wider space equally, so the grid always fills its card. */
  dayWidth?: number;
  rowHeight?: number;
  /** Opt-in desktop workspace; "remaining" fits the available screen height. Embedded/native defaults stay unchanged. */
  viewportHeight?: string;
  /** Optional summary beside the legend in a desktop workspace. */
  footer?: ReactNode;
  groups?: readonly TapeChartRoomGroup[];
  onGroupToggle?: (id: string) => void;
  /** Hide the second line on bars; all details remain in the tooltip and accessible name. */
  compact?: boolean;
  roomColumnWidth?: number;
}

const tones = Object.keys(toneColors) as TapeChartTone[];
/** Which stay of a folded day leads it: the guest in the room, then the arrivals, then the departed. */
const prominence: Record<TapeChartTone, number> = { blocked: 0, active: 1, upcoming: 2, tentative: 3, finished: 4 };
/** A room block takes the top lane, then live stays; a departed stay never pushes a live one down. */
const laneRank = (segment: TapeChartSegment) => (segment.tone === 'blocked' ? -1 : segment.tone === 'finished' ? 1 : 0);
const headerHeight = 48;

interface Row {
  key: string;
  roomId: string | null;
  title: string;
  subtitle?: string;
  lanes: TapeBlock<TapeChartSegment>[][];
}

/**
 * Rooms × days occupancy grid. Every row is a flex line of day cells and stay blocks whose widths
 * are whole days, so nothing is positioned by coordinates. A day is at least `dayWidth` wide and
 * grows with the card: a block grows by its day count, so blocks stay aligned with the day columns.
 * The room column stays in place while the day columns scroll horizontally once they no longer fit.
 * Checked-out stays stay drawn, muted; a room's same-day stays fold into one block that expands in
 * place. Hovering or focusing a block shows its full label, detail, status and dates.
 * Presentation only: data and actions come from the caller.
 */
export function TapeChart({
  label,
  from,
  days,
  rooms,
  unassigned = [],
  unassignedLabel,
  roomColumnLabel,
  toneLabels,
  onSegmentPress,
  onCellPress,
  today = todayIsoDate(),
  locale,
  dayWidth = 56,
  rowHeight = 44,
  viewportHeight,
  footer,
  groups,
  onGroupToggle,
  compact = false,
  roomColumnWidth = 152,
}: TapeChartProps) {
  const t = useUiText();
  const format = useCalendarFormat(locale);
  // Resolve from the page theme before Tooltip applies its inverse component theme.
  const tipSurface = useApplicationColor('operationsSurfacePaleThemed');
  const tipText = useApplicationColor('operationsTextThemed');
  const tipBorder = useApplicationColor('operationsCardBorderThemed');
  const hovered = useRef<string | null>(null);
  const [tip, setTip] = useState<string | null>(null);
  /** Folded days the user opened, as `rowKey@date`. */
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const dates = useMemo(
    () => Array.from({ length: Math.max(0, days) }, (_, index) => addDays(from, index)),
    [from, days],
  );
  const rows: Row[] = useMemo(() => {
    const lanes = (key: string, segments: readonly TapeChartSegment[]) =>
      tapeLanes(segments, from, dates.length, {
        rank: laneRank,
        expanded: new Set(dates.flatMap((date, index) => (expanded.has(`${key}@${date}`) ? [index] : []))),
      });
    // An open block runs past the last visible day.
    const pastWindow = addDays(from, Math.max(1, dates.length));
    const blocks = (room: TapeChartRoom): TapeChartSegment[] =>
      (room.outOfOrder ?? []).map((block, index) => ({
        id: `out-of-order-${index}-${block.from}`,
        label: block.label ?? toneLabels.blocked,
        detail: block.detail,
        checkIn: block.from,
        checkOut: block.to ?? (pastWindow > block.from ? pastWindow : addDays(block.from, 1)),
        tone: 'blocked',
        openEnded: block.to === undefined,
      }));
    const roomRows = rooms.map((room) => ({
      key: room.id,
      roomId: room.id,
      title: room.code,
      subtitle: room.typeLabel,
      lanes: lanes(room.id, [...blocks(room), ...room.segments]),
    }));
    // The group exists for what it draws: a stay with no night in the window leaves no row behind.
    const waiting = lanes('unassigned', unassigned);
    if (!waiting.some((lane) => lane.some((block) => block.kind !== 'day'))) return roomRows;
    return [
      ...roomRows,
      {
        key: 'unassigned',
        roomId: null,
        title: unassignedLabel ?? t('Chưa xếp phòng'),
        lanes: waiting,
      },
    ];
  }, [rooms, unassigned, unassignedLabel, from, dates, expanded, toneLabels]);

  // A block spanning `count` days: at least `count` narrowest days, growing by `count` shares of the free width.
  const daySpan = (count: number) => ({ flexGrow: count, flexShrink: 0, flexBasis: count * dayWidth }) as const;
  const dateRange = (item: TapeChartSegment) =>
    item.openEnded
      ? t('Từ {0}', format.short(item.checkIn))
      : t('{0} – {1}', format.short(item.checkIn), format.short(item.checkOut));
  const describe = (item: TapeChartSegment) =>
    t(
      '{0}, {1}: {2}',
      [item.label, item.note, item.detail, item.badge].filter(Boolean).join(' · '),
      toneLabels[item.tone],
      dateRange(item),
    );

  /** One open tooltip at a time; it opens on focus, or on hover after a short delay, and never covers a press. */
  /** `expanded` is the trigger's disclosure state; without it the trigger is not announced as expandable. */
  const withTip = (id: string, trigger: ReactElement, content: ReactElement, expanded?: boolean) => (
    <Tooltip
      open={tip === id}
      onOpenChange={(open: boolean) =>
        setTip((current) => (open ? (hovered.current === id ? id : current) : current === id ? null : current))
      }
      placement="top"
      focus={{ enabled: true, visibleOnly: false }}
      offset={6}
      delay={{ open: 350, close: 0 }}
    >
      {/* The trigger would otherwise announce the tooltip as an expanded/collapsed disclosure. */}
      <Tooltip.Trigger asChild aria-expanded={expanded}>
        {trigger}
      </Tooltip.Trigger>
      <Tooltip.Content
        unstyled
        pointerEvents="none"
        maxWidth={320}
        paddingHorizontal={10}
        paddingVertical={8}
        gap={2}
        borderRadius={8}
        borderWidth={1}
        borderColor={tipBorder}
        backgroundColor={tipSurface}
        shadowColor={tipText}
        shadowOpacity={0.08}
        shadowRadius={10}
        shadowOffset={{ width: 0, height: 4 }}
      >
        {content}
      </Tooltip.Content>
    </Tooltip>
  );
  const tipHandlers = (id: string) => ({
    onPointerEnter: () => {
      hovered.current = id;
    },
    onPointerLeave: () => {
      hovered.current = null;
      setTip((current) => (current === id ? null : current));
    },
    onFocus: () => setTip(id),
    onBlur: () => setTip((current) => (current === id ? null : current)),
  });

  const cell = (row: Row, index: number) => {
    const date = dates[index]!;
    const current = date === today;
    const weekend = weekdayOf(date) === 0 || weekdayOf(date) === 6;
    const background = current
      ? '$operationsTapeTodaySurfaceThemed'
      : weekend
        ? '$desktopSurfaceSubtle'
        : 'transparent';
    const common = {
      ...daySpan(1),
      height: rowHeight,
      borderRightWidth: 1,
      borderColor: '$desktopDivider',
      backgroundColor: background,
    } as const;
    if (!onCellPress || row.roomId === null) return <YStack key={index} {...common} />;
    const roomId = row.roomId;
    return (
      <Button
        key={index}
        intent="ghost"
        {...common}
        minWidth={0}
        borderRadius={0}
        padding={0}
        backgroundColor={background}
        hoverStyle={{ backgroundColor: '$subtle', opacity: 1 }}
        aria-label={t('{0}, {1}', row.title, format.full(date))}
        onPress={() => onCellPress(roomId, date)}
      />
    );
  };

  /** The bar's frame: a coloured block, square where the stay runs past the window. */
  const frame = (tone: TapeChartTone, span: number, continuesBefore: boolean, continuesAfter: boolean) => {
    const colors = toneColors[tone];
    const leftRadius = continuesBefore ? 0 : 8;
    const rightRadius = continuesAfter ? 0 : 8;
    return {
      flex: 1,
      minWidth: 0,
      height: '100%',
      // A one-day bar keeps its width for the text.
      paddingHorizontal: span > 1 ? 8 : 4,
      paddingVertical: 2,
      justifyContent: 'center',
      alignItems: 'flex-start',
      gap: 0,
      backgroundColor: colors.fill,
      hoverStyle: { backgroundColor: colors.fill, opacity: 1 },
      pressStyle: { backgroundColor: colors.fill, opacity: 1 },
      ...(isWeb
        ? { focusVisibleStyle: { outlineWidth: 0, boxShadow: `inset 0 0 0 2px var(--${colors.text.slice(1)})` } }
        : {}),
      borderWidth: 0,
      borderTopLeftRadius: leftRadius,
      borderBottomLeftRadius: leftRadius,
      borderTopRightRadius: rightRadius,
      borderBottomRightRadius: rightRadius,
    } as const;
  };
  /**
   * The name on one line, cut with an ellipsis when the bar is short (a one-day bar included), and the code under it,
   * so even a one-night stay keeps its booking code on the board (R6 Low 4); the full name is in the tooltip. A one-day
   * bar shows the segment's short forms when it has them (R7-11).
   */
  const lines = (
    tone: TapeChartTone,
    main: string,
    detail: string | undefined,
    muted: boolean,
    attention = false,
    badge?: string,
  ) => (
    <>
      <XStack width="100%" minWidth={0} alignItems="center" gap={4}>
        <Text
          fontSize={12}
          lineHeight={16}
          fontWeight={tone === 'finished' ? '500' : '600'}
          fontStyle={muted ? 'italic' : 'normal'}
          color={toneColors[tone].text}
          numberOfLines={1}
          maxWidth="100%"
          flex={1}
          minWidth={0}
          textAlign="left"
        >
          {main}
        </Text>
        {badge && (
          <Text fontSize={11} lineHeight={16} fontWeight="600" color={toneColors[tone].text} flexShrink={0}>
            {badge}
          </Text>
        )}
      </XStack>
      {(!compact || attention) && detail !== undefined && (
        <Text fontSize={11} lineHeight={14} color={toneColors[tone].text} numberOfLines={1} maxWidth="100%">
          {detail}
        </Text>
      )}
    </>
  );
  const tipLines = (item: TapeChartSegment) => (
    <>
      <Text fontSize={12} lineHeight={16} fontWeight="600" color={tipText}>
        {item.label}
      </Text>
      {item.note !== undefined && (
        <Text fontSize={11} lineHeight={14} color={tipText} opacity={0.75}>
          {item.note}
        </Text>
      )}
      <Text fontSize={11} lineHeight={14} color={tipText}>
        {[item.detail, item.badge, toneLabels[item.tone]].filter(Boolean).join(' · ')}
      </Text>
      <Text fontSize={11} lineHeight={14} color={tipText}>
        {dateRange(item)}
      </Text>
    </>
  );
  const slot = (key: string, span: number, child: ReactElement) => (
    <XStack
      key={key}
      {...daySpan(span)}
      height={rowHeight}
      padding={3}
      borderRightWidth={1}
      borderColor="$desktopDivider"
    >
      {child}
    </XStack>
  );

  const segment = (row: Row, block: Extract<TapeBlock<TapeChartSegment>, { kind: 'segment' }>) => {
    const { item } = block;
    const tipId = `${row.key}:${item.id}`;
    const style = frame(item.tone, block.span, block.continuesBefore, block.continuesAfter);
    const narrow = block.span === 1;
    const content = lines(
      item.tone,
      (narrow && item.shortLabel) || item.label,
      (compact && item.attention) || (narrow && item.shortDetail) || item.detail,
      item.unnamed === true,
      !!item.attention,
      item.badge,
    );
    // A room block has no booking to open.
    const trigger =
      onSegmentPress && !item.readOnly && item.tone !== 'blocked' ? (
        <Button
          intent="ghost"
          {...style}
          flexDirection="column"
          aria-label={describe(item)}
          {...tipHandlers(tipId)}
          onPress={() => {
            setTip(null);
            onSegmentPress(item, row.roomId);
          }}
        >
          {content}
        </Button>
      ) : (
        <YStack {...style} aria-label={describe(item)} role="img" {...tipHandlers(tipId)}>
          {content}
        </YStack>
      );
    return slot(`segment-${item.id}`, block.span, withTip(tipId, trigger, tipLines(item)));
  };

  /** A room's same-day stays as one day block; pressing it lists them one per lane, or folds them back. */
  const group = (row: Row, block: Extract<TapeBlock<TapeChartSegment>, { kind: 'group' }>) => {
    const date = dates[block.start]!;
    const key = `${row.key}@${date}`;
    const lead = block.items.reduce((best, item) => (prominence[item.tone] < prominence[best.tone] ? item : best));
    const heading = t('{0} lượt trong ngày {1}', block.items.length, format.short(date));
    const detail = block.expanded ? t('Thu gọn') : block.items.map((item) => item.detail ?? item.label).join(', ');
    const trigger = (
      <Button
        intent="ghost"
        {...frame(lead.tone, 1, false, false)}
        flexDirection="column"
        aria-label={`${heading}: ${block.items.map(describe).join('; ')}`}
        {...tipHandlers(key)}
        onPress={() => {
          setTip(null);
          setExpanded((current) => {
            const next = new Set(current);
            if (!next.delete(key)) next.add(key);
            return next;
          });
        }}
      >
        {lines(lead.tone, t('{0} lượt', block.items.length), detail, false)}
      </Button>
    );
    const content = (
      <>
        <Text fontSize={12} lineHeight={16} fontWeight="600" color={tipText}>
          {heading}
        </Text>
        {block.items.map((item) => (
          <Text key={item.id} fontSize={11} lineHeight={14} color={tipText}>
            {[item.label, item.detail, item.badge, toneLabels[item.tone]].filter(Boolean).join(' · ')}
          </Text>
        ))}
      </>
    );
    return slot(`group-${date}`, 1, withTip(key, trigger, content, block.expanded));
  };

  const roomLabel = (row: Row) => (
    <YStack height="100%" justifyContent="center" paddingHorizontal="$md">
      <Text fontSize={13} lineHeight={18} fontWeight="600" numberOfLines={1}>
        {row.title}
      </Text>
      {!groups && row.subtitle !== undefined && (
        <Text muted fontSize={11} numberOfLines={1}>
          {row.subtitle}
        </Text>
      )}
    </YStack>
  );
  const viewportRows: TapeViewportRow[] = [];
  const addRow = (row: Row) =>
    viewportRows.push({
      id: row.key,
      height: row.lanes.length * rowHeight + 1,
      label: () => roomLabel(row),
      cells: () => (
        <YStack>
          {row.lanes.map((lane, index) => (
            <XStack key={index} height={rowHeight}>
              {lane.map((block) =>
                block.kind === 'day'
                  ? cell(row, block.index)
                  : block.kind === 'group'
                    ? group(row, block)
                    : segment(row, block),
              )}
            </XStack>
          ))}
        </YStack>
      ),
    });
  if (groups) {
    rows.filter((row) => row.roomId === null).forEach(addRow);
    for (const section of groups) {
      viewportRows.push({
        id: `section-${section.id}`,
        height: 40,
        heading: true,
        label: () => (
          <Button
            intent="ghost"
            height={39}
            justifyContent="flex-start"
            borderRadius={0}
            aria-expanded={!section.collapsed}
            onPress={() => onGroupToggle?.(section.id)}
          >
            {section.collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
            <Text fontSize={13} fontWeight="600">
              {section.label}
            </Text>
          </Button>
        ),
        cells: () => null,
      });
      if (!section.collapsed)
        rows.filter((row) => row.roomId !== null && section.roomIds.includes(row.roomId)).forEach(addRow);
    }
  } else rows.forEach(addRow);
  const dateHeader = (
    <XStack height={headerHeight} borderBottomWidth={1} borderColor="$borderColor" backgroundColor="$cardFooter">
      {dates.map((date) => {
        const current = date === today;
        return (
          <YStack
            key={date}
            {...daySpan(1)}
            alignItems="center"
            justifyContent="center"
            borderRightWidth={1}
            borderColor="$desktopDivider"
            backgroundColor={current ? '$operationsTapeTodaySurfaceThemed' : 'transparent'}
            aria-label={format.full(date)}
          >
            <Text fontSize={11} lineHeight={14} color={current ? '$primary' : '$muted'}>
              {format.weekday(date)}
            </Text>
            <Text fontSize={13} lineHeight={18} fontWeight="600" color={current ? '$primary' : '$color'}>
              {format.dayMonth(date)}
            </Text>
          </YStack>
        );
      })}
    </XStack>
  );
  return (
    <YStack gap="$sm" minWidth={0}>
      {isWeb && viewportHeight ? (
        <TapeChartViewport
          label={label}
          height={viewportHeight}
          roomWidth={roomColumnWidth}
          timelineWidth={dates.length * dayWidth}
          corner={
            <YStack height="100%" justifyContent="center" paddingHorizontal="$md">
              <Text variant="caption" muted>
                {roomColumnLabel ?? t('Phòng')}
              </Text>
            </YStack>
          }
          header={dateHeader}
          rows={viewportRows}
          onScroll={() => setTip(null)}
        />
      ) : (
        <XStack
          aria-label={label}
          role="group"
          borderWidth={1}
          borderColor="$borderColor"
          borderRadius="$surface"
          overflow="hidden"
          backgroundColor="$background"
        >
          <YStack width={roomColumnWidth} flexShrink={0} borderRightWidth={1} borderColor="$borderColor">
            <YStack
              height={headerHeight}
              justifyContent="center"
              paddingHorizontal="$md"
              borderBottomWidth={1}
              borderColor="$borderColor"
              backgroundColor="$cardFooter"
            >
              <Text variant="caption" muted>
                {roomColumnLabel ?? t('Phòng')}
              </Text>
            </YStack>
            {rows.map((row) => (
              <YStack
                key={row.key}
                height={row.lanes.length * rowHeight + 1}
                justifyContent="center"
                paddingHorizontal="$md"
                borderBottomWidth={1}
                borderColor="$desktopDivider"
                backgroundColor={row.roomId === null ? '$desktopSurfaceSubtle' : '$background'}
              >
                <Text fontSize={13} lineHeight={18} fontWeight="600" numberOfLines={1}>
                  {row.title}
                </Text>
                {row.subtitle !== undefined && (
                  <Text muted fontSize={11} lineHeight={14} numberOfLines={1}>
                    {row.subtitle}
                  </Text>
                )}
              </YStack>
            ))}
          </YStack>
          <ScrollView
            horizontal
            flex={1}
            showsHorizontalScrollIndicator={isWeb}
            contentContainerStyle={{ flexGrow: 1 }}
            onScroll={() => setTip(null)}
            scrollEventThrottle={64}
          >
            <YStack flexGrow={1}>
              {dateHeader}
              {rows.map((row) => (
                <YStack
                  key={row.key}
                  borderBottomWidth={1}
                  borderColor="$desktopDivider"
                  height={row.lanes.length * rowHeight + 1}
                >
                  {row.lanes.map((lane, laneIndex) => (
                    <XStack key={laneIndex} height={rowHeight}>
                      {lane.map((block) =>
                        block.kind === 'day'
                          ? cell(row, block.index)
                          : block.kind === 'group'
                            ? group(row, block)
                            : segment(row, block),
                      )}
                    </XStack>
                  ))}
                </YStack>
              ))}
            </YStack>
          </ScrollView>
        </XStack>
      )}
      <XStack gap="$sm" flexWrap="wrap" alignItems="center" justifyContent="space-between">
        <XStack gap={16} flexWrap="wrap" flexShrink={1} minWidth={0} maxWidth="100%">
          {tones
            .filter((tone) => tone !== 'blocked' || rooms.some((room) => room.outOfOrder?.length))
            .map((tone) => (
              <ChartLegendItem key={tone} color={toneColors[tone].fill} label={toneLabels[tone]} />
            ))}
        </XStack>
        {footer}
      </XStack>
    </YStack>
  );
}
