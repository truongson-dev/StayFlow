import { ActivityIndicator } from './activity-indicator.web';
import { Children, createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { isWeb, useMedia, XStack, YStack, type TamaguiElement } from 'tamagui';
import { Button } from './button';
import type { HelpContent } from './help-content';
import { HelpTip } from './help-tip';
import { Input, type InputProps } from './input';
import { MultilineInput } from './multiline-input';
import { Text } from './typography';
import { FieldErrorText, FieldLabel } from './form-controls';
import { useFieldFocusTarget } from './focus-field';
import { useFormFieldError } from './form-scope';
import { RadioMark } from './radio-mark';
import { SelectField } from './select-field';
import { useReducedMotion } from './use-reduced-motion';
import { Check, ChevronLeft, ChevronRight } from '../icons';
import { useUiText } from '../i18n/use-ui-text';
import { tabFocusIndex } from './tab-keyboard';
import { tabLayout } from './tab-layout';
import { useControlGeometry } from './control-density';

const FlatTableContext = createContext(false);

export interface DataColumn<Row> {
  key: string;
  title: string;
  /** What the column's figures mean, behind a "?" after the title. */
  help?: HelpContent;
  width?: number;
  /**
   * Fit tables only: the narrowest the column may get, its content's width. A fit table that cannot give every
   * column its minimum scrolls sideways inside the card instead of clipping a cell.
   */
  minWidth?: number;
  align?: 'left' | 'right';
  render: (row: Row) => ReactNode;
}

// Structural browser ports keep the shared package typecheck compatible with native's minimal DOM declarations.
interface ScrollBox {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
  scrollBy(options: { left: number; behavior: 'smooth' }): void;
  getBoundingClientRect?(): { left: number; width: number };
  querySelectorAll?(selector: string): ArrayLike<{ getBoundingClientRect(): { left: number; width: number } }>;
  addEventListener(type: 'scroll', listener: () => void, options?: { passive: boolean }): void;
  removeEventListener(type: 'scroll', listener: () => void): void;
}
type SizeObserver = new (onResize: () => void) => { observe(target: unknown): void; disconnect(): void };
const scrollBox = (target: unknown): ScrollBox | null =>
  target && typeof (target as ScrollBox).scrollBy === 'function' ? (target as ScrollBox) : null;

interface TabElement {
  tabIndex: number;
  focus(): void;
  scrollIntoView(options: { block: 'nearest'; inline: 'nearest' }): void;
}
interface TabListElement {
  querySelectorAll(selector: string): ArrayLike<TabElement>;
  contains(element: unknown): boolean;
}
const tabElements = (target: unknown): TabElement[] =>
  target && typeof (target as TabListElement).querySelectorAll === 'function'
    ? Array.from((target as TabListElement).querySelectorAll('[role="tab"]'))
    : [];

/** Which sides of a sideways-scrolling box hide content (web); never either on native. */
function useHiddenSides(ref: { current: unknown }, layoutKey: string) {
  const [sides, setSides] = useState({ start: false, end: false });
  useEffect(() => {
    const box = scrollBox(ref.current);
    if (!box) return;
    const measure = () => {
      const start = box.scrollLeft > 1;
      const end = box.scrollLeft + box.clientWidth < box.scrollWidth - 1;
      setSides((current) => (current.start === start && current.end === end ? current : { start, end }));
    };
    measure();
    box.addEventListener('scroll', measure, { passive: true });
    const Observer = (globalThis as { ResizeObserver?: SizeObserver }).ResizeObserver;
    const observer = Observer ? new Observer(measure) : null;
    observer?.observe(box);
    return () => {
      box.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [ref, layoutKey]);
  return sides;
}

/** The right-edge fade over columns still out of view. */
const TABLE_EDGE_FADE = 'linear-gradient(to left, transparent 0, #000 40px)';
/** Figures share digit widths so a column of amounts lines up (web; inherited by the cell's text). */
const figureCell = { fontVariantNumeric: 'tabular-nums' } as const;
/** Brings the row a screen was opened on into view as it mounts (web); a native row has no `scrollIntoView`. */
const showCurrentRow = (row: unknown) =>
  (row as { scrollIntoView?: (options: { block: 'center'; inline: 'nearest' }) => void } | null)?.scrollIntoView?.({
    block: 'center',
    inline: 'nearest',
  });

/** Desktop tables scroll within their card, retain frozen first columns and wrap headers. */
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  label,
  footer,
  footerHeight = 64,
  appearance = 'default',
  fit = false,
  dense = false,
  emptyMessage,
  emptyState,
  filtered = false,
  current,
}: {
  columns: DataColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  label: string;
  footer?: ReactNode;
  footerHeight?: number;
  appearance?: 'default' | 'comfortable' | 'flat' | 'soft';
  fit?: boolean;
  /** A short summary table of single-line figures (a dashboard breakdown): lower rows. */
  dense?: boolean;
  /**
   * What the table says without rows while no search or filter narrows it, such as "Chưa có đăng ký dùng thử."
   * (R7-14). Without it, or while `filtered`, an empty table says no row matches.
   */
  emptyMessage?: string;
  /**
   * A screen state (an `EmptyState` with its first step) that takes the place of the headers and the empty line while
   * the table has no rows and no search or filter narrows it. A narrowed empty table still says no row matches.
   */
  emptyState?: ReactNode;
  /** A search or filter is narrowing the rows, so an empty table means nothing matches. */
  filtered?: boolean;
  /**
   * The row a link opened this table on: it is tinted, marked `aria-current` and scrolled into view when it appears,
   * so the person lands on the exact item instead of searching the list for it.
   */
  current?: (row: Row) => boolean;
}) {
  const t = useUiText();
  const empty = rows.length === 0;
  const firstUse = empty && !!emptyState && !filtered;
  const fitColumns = fit || empty;
  const soft = appearance === 'soft';
  const flat = appearance === 'flat' || soft;
  const tableWidth = Math.max(
    appearance !== 'default' ? 1200 : 760,
    columns.reduce((sum, c) => sum + (c.width || 96), 0),
  );
  // A fitColumns table shares the card width by column weight. Too narrow to give every column its width (a phone), it
  // keeps the widths and scrolls sideways inside the card instead, so money and actions are never cut off.
  // Outer insets must not steal content space from the frozen identifier or final action column on narrow screens.
  const outerInset = (c: DataColumn<Row>) =>
    (flat && c === columns[0] ? 12 : 0) + (flat && c === columns[columns.length - 1] ? 12 : 0);
  const fitWidth = (c: DataColumn<Row>) => Math.max(c.width ?? 200, c.minWidth ?? 0) + outerInset(c);
  const narrowCell =
    fitColumns && !empty ? (c: DataColumn<Row>) => ({ flexBasis: fitWidth(c), flexShrink: 0 }) : () => undefined;
  const narrowRow = fitColumns && !empty ? { minWidth: columns.reduce((sum, c) => sum + fitWidth(c), 0) } : undefined;
  // Column minimums hold at any width: wider than the card, the fitColumns table scrolls sideways like the narrow one.
  // The desktop floor needs the same outer insets as narrow rows; otherwise a date or identifier loses 12 px.
  const cellFloor = (c: DataColumn<Row>) =>
    fitColumns && !empty && c.minWidth !== undefined ? c.minWidth + outerInset(c) : 0;
  const rowFloor = columns.reduce((sum, c) => sum + cellFloor(c), 0);
  const scroller = useRef<TamaguiElement>(null);
  const sides = useHiddenSides(scroller, `${columns.map((c) => c.key).join()}:${rows.length}`);
  const overflowing = sides.start || sides.end;
  // Once the columns overflow, a fitColumns table freezes its first column (the row's name or date) at the left edge.
  const frozen = (index: number, background: string) =>
    fitColumns && overflowing && index === 0
      ? {
          position: 'sticky' as const,
          left: 0,
          zIndex: 1,
          backgroundColor: background,
          borderRightWidth: sides.start ? 1 : 0,
          borderColor: '$borderColor',
        }
      : undefined;
  return (
    <FlatTableContext.Provider value={flat}>
      <YStack
        borderWidth={appearance === 'flat' ? 0 : 1}
        borderColor={soft ? '$desktopBorder' : '$borderColor'}
        borderRadius={appearance === 'flat' ? 0 : soft ? 14 : 12}
        backgroundColor="$background"
        overflow="hidden"
      >
        {firstUse ? (
          emptyState
        ) : (
          <YStack
            ref={scroller}
            overflow={empty || (fitColumns && !rowFloor) ? 'hidden' : 'scroll'}
            $formNarrow={fitColumns && !empty ? { overflow: 'scroll' } : undefined}
            minWidth={0}
            tabIndex={overflowing ? 0 : undefined}
            role="table"
            aria-label={label}
            style={{
              ...(isWeb ? { overflowX: empty ? 'hidden' : 'auto', overflowY: 'hidden' } : {}),
              ...(sides.end ? { maskImage: TABLE_EDGE_FADE, WebkitMaskImage: TABLE_EDGE_FADE } : {}),
            }}
          >
            <XStack
              role="row"
              minWidth={fitColumns ? rowFloor : tableWidth}
              $formNarrow={narrowRow}
              backgroundColor="$cardFooter"
              minHeight={48}
              alignItems="center"
            >
              {columns.map((c, index) => (
                <Text
                  role="columnheader"
                  textAlign={c.align}
                  key={c.key}
                  width={fitColumns ? undefined : c.width}
                  minWidth={cellFloor(c)}
                  flex={fitColumns ? (c.width ?? 200) : c.width ? undefined : 1}
                  flexBasis={fitColumns ? 0 : undefined}
                  $formNarrow={narrowCell(c)}
                  alignSelf="stretch"
                  display="flex"
                  alignItems="center"
                  justifyContent={c.align === 'right' ? 'flex-end' : 'flex-start'}
                  paddingVertical={8}
                  {...frozen(index, '$cardFooter')}
                  paddingLeft={flat && index === 0 ? 20 : fitColumns ? 8 : 16}
                  paddingRight={flat && index === columns.length - 1 ? 20 : fitColumns ? 8 : 16}
                  textTransform={flat ? 'uppercase' : undefined}
                  letterSpacing={0}
                  fontSize={flat ? 12 : appearance !== 'default' ? 14 : 12}
                  fontWeight="600"
                  color="$muted"
                >
                  {c.title}
                  {c.help && <HelpTip subject={c.title} help={c.help} />}
                </Text>
              ))}
            </XStack>
            {rows.map((row) => (
              <XStack
                key={rowKey(row)}
                ref={current?.(row) ? showCurrentRow : undefined}
                role="row"
                aria-current={current?.(row) ? 'true' : undefined}
                minWidth={fitColumns ? rowFloor : tableWidth}
                $formNarrow={narrowRow}
                minHeight={dense ? 44 : appearance !== 'default' ? 64 : 57}
                alignItems="center"
                borderTopWidth={1}
                borderColor={flat ? '$desktopDivider' : '$borderColor'}
                backgroundColor={current?.(row) ? '$operationsInfoSurfaceThemed' : undefined}
                hoverStyle={{ backgroundColor: flat ? '$desktopSurfaceSubtle' : '$cardFooter' }}
              >
                {columns.map((c, index) => (
                  <YStack
                    role="cell"
                    key={c.key}
                    width={fitColumns ? undefined : c.width}
                    flex={fitColumns ? (c.width ?? 200) : c.width ? undefined : 1}
                    flexBasis={fitColumns ? 0 : undefined}
                    $formNarrow={narrowCell(c)}
                    overflow={fitColumns ? 'hidden' : 'visible'}
                    minWidth={cellFloor(c)}
                    alignItems={c.align === 'right' ? 'flex-end' : undefined}
                    justifyContent="center"
                    alignSelf="stretch"
                    paddingLeft={flat && index === 0 ? 20 : fitColumns ? 8 : 16}
                    paddingRight={flat && index === columns.length - 1 ? 20 : fitColumns ? 8 : 16}
                    paddingVertical={dense ? 8 : 12}
                    style={c.align === 'right' ? figureCell : undefined}
                    {...frozen(index, '$background')}
                  >
                    {c.render(row)}
                  </YStack>
                ))}
              </XStack>
            ))}
            {!rows.length && (
              <Text role="status" padding={32} textAlign="center" muted>
                {emptyMessage && !filtered ? emptyMessage : t('Không có kết quả phù hợp')}
              </Text>
            )}
          </YStack>
        )}
        {footer && (
          <XStack
            minHeight={footerHeight}
            paddingHorizontal={soft ? 20 : fitColumns ? 8 : 16}
            borderTopWidth={1}
            borderColor={soft ? '$desktopDivider' : '$borderColor'}
            alignItems="center"
            justifyContent="space-between"
          >
            {footer}
          </XStack>
        )}
      </YStack>
    </FlatTableContext.Provider>
  );
}

export interface TabItem {
  value: string;
  label: string;
  icon?: ReactNode;
  /** An optional count after the label, such as open tickets. */
  count?: number;
  /**
   * For a strip with little room: the tab shows its `icon` and `count`, and this short name only while it is
   * selected, never `label` itself. `label` stays the tab's accessible name, so it reads in full ("Đang xử lý (1)")
   * whichever tab is selected. Without it the tab shows `label`.
   */
  short?: string;
}

/**
 * The one tab strip of the desktop apps (R5-14): underlined tabs in one row, an optional count per tab, and scroll
 * arrows only while the tabs overflow the row (web).
 */
export function Tabs({
  items,
  value,
  onChange,
  label,
  compact = false,
}: {
  items: readonly TabItem[];
  value: string;
  onChange: (value: string) => void;
  /** The tab list's accessible name. */
  label?: string;
  /** Tighter spacing for short tab sets in detail panels; touch height stays unchanged. */
  compact?: boolean;
}) {
  const t = useUiText();
  const { height } = useControlGeometry();
  const ref = useRef<TamaguiElement>(null);
  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );
  const [focusedIndex, setFocusedIndex] = useState(selectedIndex);
  useEffect(() => setFocusedIndex(selectedIndex), [selectedIndex]);
  useEffect(() => {
    // Tamagui 2's Button sets tabIndex=0 after caller props. Apply roving focus to its browser elements;
    // native views have no querySelectorAll and keep their platform accessibility navigation.
    tabElements(ref.current).forEach((tab, index) => {
      tab.tabIndex = index === focusedIndex ? 0 : -1;
    });
  }, [focusedIndex, items]);
  const sides = useHiddenSides(ref, items.map((item) => item.label).join('\n'));
  const shift = (direction: -1 | 1) => scrollBox(ref.current)?.scrollBy({ left: direction * 240, behavior: 'smooth' });
  const arrow = (direction: -1 | 1) =>
    (sides.start || sides.end) && (
      <Button
        intent="ghost"
        iconOnly
        aria-label={direction < 0 ? t('Cuộn tab sang trái') : t('Cuộn tab sang phải')}
        disabled={direction < 0 ? !sides.start : !sides.end}
        onPress={() => shift(direction)}
      >
        {direction < 0 ? <ChevronLeft color="$actionTextThemed" /> : <ChevronRight color="$actionTextThemed" />}
      </Button>
    );
  return (
    <XStack gap={4} alignItems="center" borderBottomWidth={1} borderColor="$borderColor" minWidth={0}>
      {arrow(-1)}
      <XStack
        ref={ref}
        role="tablist"
        aria-label={label}
        flex={1}
        minWidth={0}
        overflow={isWeb ? 'scroll' : 'hidden'}
        style={
          isWeb ? { overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none', alignSelf: 'stretch' } : undefined
        }
        gap={compact ? 2 : 8}
        onKeyDown={(event) => {
          const tabs = tabElements(event.currentTarget);
          const index = tabs.indexOf(event.target as unknown as TabElement);
          if (index < 0) return;
          const next = tabFocusIndex(event.key, index, tabs.length);
          if (next === null) return;
          event.preventDefault();
          setFocusedIndex(next);
          tabs[next]?.focus();
          tabs[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }}
        onBlur={(event) => {
          const list = event.currentTarget as unknown as TabListElement;
          if (!list.contains?.(event.relatedTarget)) setFocusedIndex(selectedIndex);
        }}
      >
        {items.map((item) => {
          const selected = item.value === value;
          const layout = tabLayout(isWeb, selected && item.short !== undefined);
          return (
            <Button
              key={item.value}
              role={isWeb ? 'tab' : undefined}
              aria-label={item.short === undefined ? undefined : item.label}
              {...(!isWeb ? { accessibilityRole: 'tab' as const, accessibilityState: { selected } } : {})}
              aria-selected={selected}
              intent="ghost"
              borderRadius={0}
              borderBottomWidth={3}
              borderBottomColor={selected ? '$primary' : 'transparent'}
              height={height ?? 44}
              minHeight={height ?? 44}
              paddingHorizontal={compact ? 6 : 14}
              gap={compact ? 4 : undefined}
              fontSize={compact ? 13 : undefined}
              {...layout.tab}
              textProps={layout.label}
              color={selected ? '$primary' : '$muted'}
              fontWeight={selected ? '600' : '500'}
              onPress={() => onChange(item.value)}
            >
              {item.icon}
              {item.short === undefined ? item.label : selected ? item.short : null}
              {item.count !== undefined && (
                <Text
                  fontSize={12}
                  paddingHorizontal={6}
                  borderRadius={4}
                  backgroundColor="$subtle"
                  color={selected ? '$primary' : '$muted'}
                  style={figureCell}
                >
                  {item.count}
                </Text>
              )}
            </Button>
          );
        })}
      </XStack>
      {arrow(1)}
    </XStack>
  );
}

export function StatusPill({
  children,
  tone = 'success',
  compact = false,
}: {
  children: ReactNode;
  tone?: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
  compact?: boolean;
}) {
  const flat = useContext(FlatTableContext);
  const colors = {
    success: ['$desktopSuccessSurface', '$desktopSuccessText'],
    warning: ['$desktopWarningSurface', '$desktopWarningText'],
    danger: ['$desktopDangerSurface', '$desktopDangerText'],
    neutral: ['$subtle', '$muted'],
    info: ['$subtle', '$primary'],
  } as const;
  const [bg, fg] = colors[tone];
  return (
    <XStack
      alignSelf="flex-start"
      minWidth={compact ? 0 : 116}
      maxWidth={compact ? '100%' : undefined}
      alignItems="center"
      gap={6}
      paddingHorizontal={8}
      height={24}
      borderRadius={20}
      backgroundColor={bg}
    >
      <YStack width={6} height={6} flexShrink={0} borderRadius={3} backgroundColor={fg} />
      <Text
        fontSize={12}
        fontWeight={flat ? '700' : '600'}
        color={fg}
        numberOfLines={compact ? 1 : undefined}
        flexShrink={compact ? 1 : undefined}
      >
        {children}
      </Text>
    </XStack>
  );
}

/**
 * The look every desktop form control shares with the popover select, date and time triggers: white, 10 px radius,
 * the desktop border and the primary focus ring. Inputs are never filled grey beside white selects (C11).
 */
const desktopControlStyle = {
  borderRadius: 10,
  backgroundColor: '$surfaceWhiteThemed',
  hoverStyle: { borderColor: '$desktopBorderHover' },
  focusStyle: {
    borderColor: '$primary',
    outlineWidth: 0,
    boxShadow: '0 0 0 3px color-mix(in srgb, var(--primary) 14%, transparent)',
  },
  disabledStyle: { backgroundColor: '$desktopSurfaceMuted', color: '$muted', opacity: 1 },
} as const;
/** An invalid control keeps its danger border while focused, with a danger ring in place of the primary one. */
const invalidFocusStyle = {
  borderColor: '$desktopDangerText',
  outlineWidth: 0,
  boxShadow: '0 0 0 3px color-mix(in srgb, var(--desktopDestructiveAction) 14%, transparent)',
} as const;

export function FormField({
  label,
  labelAction,
  name,
  inputName,
  id: givenId,
  initialValue = '',
  value: controlledValue,
  autoComplete,
  autoCapitalize,
  accessibilityLabel,
  placeholder,
  options,
  required,
  disabled,
  hint,
  error: givenError,
  multiline,
  type = 'text',
  onChange,
  onBlur,
  appearance = 'default',
}: {
  appearance?: 'default' | 'comfortable' | 'plain';
  label: string;
  /** Sits at the end of the label's line. */
  labelAction?: ReactNode;
  /** Registers the control in the surrounding `FormScope` for submit-time focus and the error summary. */
  name?: string;
  /** Stable native input name for browser form semantics; opt in so existing forms keep their current DOM. */
  inputName?: InputProps['name'];
  id?: string;
  initialValue?: string;
  value?: string;
  autoComplete?: InputProps['autoComplete'];
  autoCapitalize?: InputProps['autoCapitalize'];
  accessibilityLabel?: string;
  placeholder?: string;
  options?: readonly string[];
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  error?: string;
  multiline?: boolean;
  type?: 'text' | 'password' | 'email' | 'tel';
  onChange?: (value: string) => void;
  onBlur?: () => void;
}) {
  const { fieldHeight } = useControlGeometry();
  const comfortable = appearance !== 'default';
  const plain = appearance === 'plain';
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const target = useFieldFocusTarget({ name, id });
  const { error } = useFormFieldError(name, givenError);
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  const [draft, setValue] = useState(initialValue);
  const value = controlledValue ?? draft;
  const update = (value: string) => {
    setValue(value);
    onChange?.(value);
  };
  return (
    <YStack
      ref={target.frame}
      gap={8}
      minWidth={0}
      flexShrink={0}
      minHeight={isWeb ? (multiline ? 114 : 66) + (hint ? 26 : 0) : undefined}
    >
      <FieldLabel htmlFor={id} required={required} action={labelAction}>
        {label}
      </FieldLabel>
      {options ? (
        <SelectField
          id={id}
          disabled={disabled}
          invalid={!!error}
          describedBy={describedBy}
          value={value || options[0] || ''}
          options={options.map((v) => ({ value: v, label: v }))}
          onValueChange={update}
          appearance="desktop"
        />
      ) : multiline ? (
        <MultilineInput
          ref={target.control as never}
          id={id}
          disabled={disabled}
          aria-label={label}
          aria-required={required}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          value={value}
          onChangeText={update}
          onBlur={onBlur}
          placeholder={placeholder}
          minHeight={88}
          height={88}
          fontSize={comfortable ? 14 : 13}
          {...(comfortable ? desktopControlStyle : { borderColor: '$borderColor' })}
          {...(error && isWeb ? { focusStyle: invalidFocusStyle } : {})}
          borderColor={error ? '$desktopDangerText' : comfortable ? '$desktopBorder' : '$borderColor'}
        />
      ) : (
        <Input
          ref={target.control as never}
          appearance={plain ? 'desktop' : undefined}
          id={id}
          name={inputName}
          aria-label={accessibilityLabel ?? label}
          disabled={disabled}
          aria-required={required}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          value={value}
          placeholder={placeholder}
          onChangeText={update}
          onBlur={onBlur}
          secureTextEntry={type === 'password'}
          type={type}
          inputMode={type === 'email' ? 'email' : undefined}
          keyboardType={type === 'email' ? 'email-address' : type === 'tel' ? 'phone-pad' : undefined}
          autoComplete={autoComplete ?? (type === 'email' ? 'email' : undefined)}
          autoCapitalize={autoCapitalize ?? (type === 'email' || type === 'password' ? 'none' : undefined)}
          autoCorrect={type === 'email' || type === 'password' ? false : undefined}
          multiline={multiline}
          height={isWeb ? (comfortable ? 44 : 40) : fieldHeight}
          minHeight={isWeb ? undefined : fieldHeight}
          {...(comfortable ? desktopControlStyle : {})}
          {...(!isWeb && comfortable
            ? {
                focusStyle: { borderColor: error ? '$desktopDangerText' : '$primary', borderWidth: 2, outlineWidth: 0 },
              }
            : {})}
          {...(error && isWeb ? { focusStyle: invalidFocusStyle } : {})}
          textAlignVertical={multiline ? 'top' : 'center'}
          paddingVertical={multiline ? 12 : 0}
          borderColor={error ? '$desktopDangerText' : comfortable ? '$desktopBorder' : '$borderColor'}
        />
      )}
      {error && <FieldErrorText id={`${id}-error`}>{error}</FieldErrorText>}
      {hint && (
        <Text id={`${id}-hint`} fontSize={12} color="$muted">
          {hint}
        </Text>
      )}
    </YStack>
  );
}
/** Most fields a `FormGrid` row holds by default; a longer list wraps instead of squeezing every label (C03). */
const FORM_GRID_MAX_COLUMNS = 3;
/** The narrowest a grid field gets: its label on one or two lines and a readable control. */
const FORM_GRID_MIN_COLUMN_WIDTH = 200;
/**
 * Width of one of `columns` equal columns separated by `gap` px. A CSS `calc()` (desktop web only: FormGrid serves
 * Console forms); Tamagui passes it through, but its dimension type only names numbers and percentages.
 */
export const formGridColumnBasis = (columns: number, gap: number) =>
  (columns <= 1 ? '100%' : `calc((100% - ${(columns - 1) * gap}px) / ${columns})`) as `${number}%`;
/**
 * Fields in rows of equal columns: as many columns as fields up to `columns` (3), each at least 200 px; extra
 * fields wrap to the next row and keep the same column width, so a lone last field never stretches. With
 * `fixedColumns`, the grid keeps all `columns` tracks however few fields it holds, so the fields of stacked panels
 * (a settings page) start on the same vertical lines. With `responsive`, below `$formNarrow` every field takes its
 * own full-width row.
 */
export function FormGrid({
  children,
  gap = 32,
  rowGap = 24,
  columns = FORM_GRID_MAX_COLUMNS,
  minColumnWidth = FORM_GRID_MIN_COLUMN_WIDTH,
  fixedColumns = false,
  responsive = false,
}: {
  children: ReactNode;
  gap?: number;
  rowGap?: number;
  columns?: number;
  fixedColumns?: boolean;
  /** Narrow numeric pairs can remain side by side without shrinking text-heavy forms. */
  minColumnWidth?: number;
  responsive?: boolean;
}) {
  const items = Children.toArray(children);
  const count = Math.max(1, fixedColumns ? columns : Math.min(columns, items.length));
  return (
    <XStack flexWrap="wrap" columnGap={gap} rowGap={rowGap} alignItems="flex-start" minWidth={0}>
      {items.map((child, index) => (
        <YStack
          key={index}
          flexGrow={0}
          flexShrink={0}
          flexBasis={formGridColumnBasis(count, gap)}
          minWidth={minColumnWidth}
          maxWidth="100%"
          $formNarrow={responsive ? { flexBasis: '100%', minWidth: 0 } : undefined}
        >
          {child}
        </YStack>
      ))}
    </XStack>
  );
}
/** A titled form card. `aside` sits at the right of the title (a status pill); `footer` holds the actions. */
export function FormPanel({
  title,
  aside,
  children,
  footer,
  gap = 28,
  minHeight,
  titleSize = 16,
  padding = 24,
  appearance = 'card',
}: {
  title?: string;
  aside?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  gap?: number;
  minHeight?: number;
  titleSize?: number;
  /** Narrow operation panels use the same surface with smaller gutters. */
  padding?: number;
  /** Embedded details reuse the dialog surface instead of nesting a card. */
  appearance?: 'card' | 'plain';
}) {
  return (
    <YStack
      borderWidth={appearance === 'plain' ? 0 : 1}
      borderColor="$borderColor"
      borderRadius={appearance === 'plain' ? 0 : 12}
      padding={appearance === 'plain' ? 0 : padding}
      gap={gap}
      minHeight={minHeight}
      backgroundColor="$background"
    >
      {title && (
        <XStack alignItems="center" justifyContent="space-between" gap={16} minWidth={0}>
          <Text fontSize={titleSize} fontWeight="600" flexShrink={1}>
            {title}
          </Text>
          {aside}
        </XStack>
      )}
      {children}
      {footer && (
        <XStack justifyContent="flex-end" gap={16}>
          {footer}
        </XStack>
      )}
    </YStack>
  );
}
export function DetailList({
  items,
  labelWidth,
  rowHeight,
}: {
  items: readonly (readonly [string, string])[];
  labelWidth?: number;
  rowHeight?: number;
}) {
  return (
    <YStack gap={rowHeight ? 0 : 20}>
      {items.map(([label, value]) => (
        <XStack key={label} gap={24} minHeight={rowHeight} alignItems="center" justifyContent="space-between">
          <Text muted width={labelWidth} fontSize={12}>
            {label}
          </Text>
          <Text
            fontWeight="600"
            textAlign={labelWidth ? 'left' : 'right'}
            flex={labelWidth ? 1 : undefined}
            flexShrink={1}
          >
            {value}
          </Text>
        </XStack>
      ))}
    </YStack>
  );
}

export function WizardSteps({
  labels,
  step,
  onChange,
  disabledSteps = [],
  compact: stacked = false,
  icons,
  readOnly = false,
  hideLabels = false,
  animated = false,
}: {
  /**
   * Soft progress instead of the busy ring: the finished line fills, each step's check eases in. Labels stay on one
   * line: they size the row, and sit under their step on a narrow screen.
   */
  animated?: boolean;
  /** One-based steps that cannot be opened yet. */
  disabledSteps?: readonly number[];
  compact?: boolean;
  /** Display authoritative workflow progress without offering navigation. */
  readOnly?: boolean;
  /** Keep accessible step labels while fitting longer workflows into narrow panels. */
  hideLabels?: boolean;
  icons?: readonly ReactNode[];
  labels: readonly string[];
  step: number;
  onChange: (step: number) => void;
}) {
  const t = useUiText();
  const reduced = useReducedMotion();
  const media = useMedia();
  const compact = stacked || (animated && media.formNarrow);
  return (
    <XStack
      minHeight={hideLabels ? 32 : 64}
      alignItems="center"
      justifyContent="center"
      paddingHorizontal={hideLabels ? 0 : 12}
      gap={compact ? 0 : 12}
    >
      {labels.map((label, i) => (
        <XStack
          key={label}
          alignItems="center"
          flex={compact || i < labels.length - 1 ? 1 : undefined}
          flexBasis={animated && !compact ? 'auto' : undefined}
          flexDirection={compact ? 'column' : 'row'}
          minWidth={0}
          flexShrink={1}
          gap={compact ? 4 : 12}
        >
          <XStack alignItems="center" width={compact ? '100%' : undefined}>
            {compact && (
              <YStack
                flex={1}
                height={2}
                backgroundColor={i === 0 ? 'transparent' : step >= i + 1 ? '$primary' : '$borderColor'}
                transition={animated && !reduced ? 'medium' : null}
                animateOnly={['backgroundColor']}
              />
            )}
            {readOnly ? (
              <YStack
                width={hideLabels ? 24 : 32}
                height={hideLabels ? 24 : 32}
                borderRadius={16}
                alignItems="center"
                justifyContent="center"
                flexShrink={0}
                backgroundColor={step >= i + 1 ? '$primary' : '$subtle'}
                aria-current={step === i + 1 ? 'step' : undefined}
                aria-label={t('Bước {0}: {1}', i + 1, label)}
              >
                {isWeb && step === i + 1 ? (
                  <ActivityIndicator size={hideLabels ? 24 : 32} inverse>
                    <Text fontSize={12} fontWeight="700" color="$primaryForeground">
                      {i + 1}
                    </Text>
                  </ActivityIndicator>
                ) : (
                  <Text fontSize={12} fontWeight="700" color={step >= i + 1 ? '$primaryForeground' : '$muted'}>
                    {step > i + 1 ? '✓' : i + 1}
                  </Text>
                )}
              </YStack>
            ) : (
              <Button
                intent={step >= i + 1 ? 'primary' : 'outline'}
                width={32}
                minWidth={32}
                height={32}
                borderRadius={16}
                padding={0}
                disabled={disabledSteps.includes(i + 1)}
                aria-current={step === i + 1 ? 'step' : undefined}
                onPress={() => {
                  if (!disabledSteps.includes(i + 1)) onChange(i + 1);
                }}
                aria-label={t('Bước {0}: {1}', i + 1, label)}
              >
                {animated && step > i + 1 ? (
                  <YStack
                    transition={reduced ? null : 'medium'}
                    animateOnly={['opacity', 'transform']}
                    enterStyle={reduced ? undefined : { opacity: 0, scale: 0.6 }}
                  >
                    <Check size={16} color="$primaryForeground" aria-hidden />
                  </YStack>
                ) : isWeb && !animated && step === i + 1 ? (
                  <ActivityIndicator size={32} inverse>
                    {icons?.[i] ?? <Text color="$primaryForeground">{i + 1}</Text>}
                  </ActivityIndicator>
                ) : (
                  (icons?.[i] ?? (step > i + 1 ? '✓' : i + 1))
                )}
              </Button>
            )}
            {compact && (
              <YStack
                flex={1}
                height={2}
                backgroundColor={i === labels.length - 1 ? 'transparent' : step > i + 1 ? '$primary' : '$borderColor'}
                transition={animated && !reduced ? 'medium' : null}
                animateOnly={['backgroundColor']}
              />
            )}
          </XStack>
          {!hideLabels && (
            <Text
              flexShrink={1}
              minWidth={0}
              fontSize={compact ? 12 : undefined}
              textAlign={compact ? 'center' : undefined}
              fontWeight={step === i + 1 ? '600' : '400'}
              color={step === i + 1 ? '$color' : '$muted'}
            >
              {label}
            </Text>
          )}
          {!compact && i < labels.length - 1 && (
            <YStack
              flex={1}
              minWidth={16}
              height={2}
              overflow="hidden"
              backgroundColor={!animated && step > i + 1 ? '$primary' : '$borderColor'}
            >
              {animated && (
                <YStack
                  height={2}
                  width={step > i + 1 ? '100%' : '0%'}
                  backgroundColor="$primary"
                  transition={reduced ? null : 'medium'}
                  animateOnly={['width']}
                />
              )}
            </YStack>
          )}
        </XStack>
      ))}
    </XStack>
  );
}

/** The body of one wizard step: it eases in from the side the wizard moved to. */
export function WizardPanel({ step, direction, children }: { step: string; direction: 1 | -1; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <YStack
      key={step}
      gap={20}
      minWidth={0}
      transition={reduced ? null : 'medium'}
      animateOnly={['opacity', 'transform']}
      enterStyle={reduced ? undefined : { opacity: 0, x: direction * 16 }}
    >
      {children}
    </YStack>
  );
}

export function InfoBanner({
  title,
  description,
  compact = false,
}: {
  title: string;
  description: string;
  compact?: boolean;
}) {
  return (
    <XStack
      backgroundColor="$subtle"
      borderColor="$borderColor"
      borderWidth={1}
      borderRadius={6}
      paddingHorizontal={12}
      paddingVertical={compact ? 6 : 10}
      gap={12}
      alignItems="center"
    >
      <Text color="$primary">●</Text>
      <YStack gap={2} flex={1}>
        <Text fontWeight="600">{title}</Text>
        <Text muted fontSize={12} lineHeight={16}>
          {description}
        </Text>
      </YStack>
    </XStack>
  );
}
/**
 * The narrowest a label/value pair may get: the 172 px label, the gap and a date or amount on one line. Two pairs
 * share a row only when the grid is at least twice as wide (a page card); in a 480 px drawer or on a phone each pair
 * takes the whole row, so a value is never squeezed into a one-word column (B101).
 */
const DESCRIPTION_ITEM_MIN_WIDTH = 360;
export function DescriptionGrid({ items }: { items: readonly (readonly [string, string, HelpContent?])[] }) {
  return (
    <XStack flexWrap="wrap" gap={0}>
      {items.map(([label, value, help]) => (
        <XStack
          key={label}
          flexGrow={1}
          flexBasis="50%"
          minWidth={DESCRIPTION_ITEM_MIN_WIDTH}
          $compact={{ minWidth: 0, flexBasis: '100%' }}
          minHeight={36}
          alignItems="center"
          gap={24}
        >
          <Text muted width={172} fontSize={12}>
            {label}
            {help && <HelpTip subject={label} help={help} />}
          </Text>
          <Text fontWeight="600" flex={1} color={value.includes('@') ? '$primary' : '$color'}>
            {value}
          </Text>
        </XStack>
      ))}
    </XStack>
  );
}
/** The whole card is the radio, so hover, press and focus cover the card rather than its title row. */
export function RadioCard({
  selected,
  label,
  description,
  onSelect,
  disabled = false,
}: {
  selected: boolean;
  label: string;
  description: string;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      role="radio"
      disabled={disabled}
      aria-checked={selected}
      aria-label={label}
      aria-description={description}
      intent="ghost"
      flexGrow={1}
      flexDirection="column"
      alignItems="stretch"
      justifyContent="flex-start"
      height="auto"
      padding={16}
      gap={10}
      borderColor={selected ? '$primary' : '$borderColor'}
      backgroundColor={selected ? '$subtle' : '$background'}
      borderRadius={10}
      onPress={onSelect}
    >
      <XStack alignItems="center" gap={8} minWidth={0}>
        <RadioMark selected={selected} />
        <Text fontWeight="600" textAlign="left" flexShrink={1}>
          {label}
        </Text>
      </XStack>
      <Text fontSize={13} textAlign="left" muted>
        {description}
      </Text>
    </Button>
  );
}

export function SwitchField({
  label,
  initialValue = true,
  hint,
  checked: controlled,
  onCheckedChange,
  disabled = false,
  inline = false,
}: {
  label: string;
  initialValue?: boolean;
  hint?: string;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  inline?: boolean;
}) {
  const t = useUiText();
  const [internal, setInternal] = useState(initialValue);
  const checked = controlled ?? internal;
  const id = useId();
  const control = (
    <Button
      role="switch"
      aria-labelledby={id}
      aria-checked={checked}
      disabled={disabled}
      onPress={() => {
        if (controlled === undefined) setInternal(!checked);
        onCheckedChange?.(!checked);
      }}
      width={32}
      minWidth={32}
      height={18}
      padding={1}
      borderRadius={9}
      justifyContent={checked ? 'flex-end' : 'flex-start'}
      backgroundColor={checked ? '$primary' : '$borderColor'}
    >
      <YStack backgroundColor="$background" width={16} height={16} borderRadius={8} />
    </Button>
  );
  if (inline)
    return (
      <XStack alignItems="center" justifyContent="space-between" gap={16}>
        <YStack flex={1} gap={4}>
          <FieldLabel id={id}>{label}</FieldLabel>
          {hint && (
            <Text muted fontSize={12}>
              {hint}
            </Text>
          )}
        </YStack>
        {control}
      </XStack>
    );
  return (
    <YStack gap={8}>
      <FieldLabel id={id}>{label}</FieldLabel>
      <XStack height={40} alignItems="center" gap={12}>
        {control}
        <Text>{checked ? t('Bật') : t('Tắt')}</Text>
      </XStack>
      {hint && (
        <Text fontSize={12} muted>
          {hint}
        </Text>
      )}
    </YStack>
  );
}
export function NumberField({
  label,
  initialValue,
  unit,
  hint,
}: {
  label: string;
  initialValue: number;
  unit: string;
  hint?: string;
}) {
  const t = useUiText();
  const [value, setValue] = useState(String(initialValue));
  const id = useId();
  return (
    <YStack gap={8}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <XStack
        borderWidth={1}
        borderColor="$borderColor"
        height={40}
        borderRadius={8}
        alignItems="center"
        paddingHorizontal={12}
        gap={16}
      >
        <Input
          id={id}
          value={value}
          onChangeText={setValue}
          flex={1}
          padding={0}
          height={38}
          borderWidth={0}
          inputMode="numeric"
        />
        <Text>{unit}</Text>
        <Button
          intent="ghost"
          aria-label={t('Giảm {0}', label)}
          height={28}
          width={20}
          minWidth={20}
          padding={0}
          color="$color"
          onPress={() => setValue(String(Number(value) - 1))}
        >
          −
        </Button>
        <Button
          intent="ghost"
          aria-label={t('Tăng {0}', label)}
          height={28}
          width={20}
          minWidth={20}
          padding={0}
          color="$color"
          onPress={() => setValue(String(Number(value) + 1))}
        >
          +
        </Button>
      </XStack>
      {hint && (
        <Text muted fontSize={12}>
          {hint}
        </Text>
      )}
    </YStack>
  );
}
export function TimeField({ label, hour }: { label: string; hour: string }) {
  const t = useUiText();
  const [h, setH] = useState(hour);
  const [m, setM] = useState('00');
  return (
    <YStack gap={8}>
      <FieldLabel>{label}</FieldLabel>
      <XStack gap={20} alignItems="center">
        <YStack flex={1}>
          <SelectField
            appearance="desktop"
            accessibilityLabel={t('{0}: giờ', label)}
            value={h}
            onValueChange={setH}
            options={Array.from({ length: 24 }, (_, i) => ({
              value: String(i).padStart(2, '0'),
              label: t('{0} giờ', String(i).padStart(2, '0')),
            }))}
          />
        </YStack>
        <Text>:</Text>
        <YStack flex={1}>
          <SelectField
            appearance="desktop"
            accessibilityLabel={t('{0}: phút', label)}
            value={m}
            onValueChange={setM}
            options={['00', '15', '30', '45'].map((v) => ({
              value: v,
              label: t('{0} phút', v),
            }))}
          />
        </YStack>
      </XStack>
      <Text muted fontSize={12}>
        {t('Định dạng 24 giờ · Áp dụng hằng ngày')}
      </Text>
    </YStack>
  );
}
