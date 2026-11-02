import { useEffect, useRef, useState } from 'react';
import { Bed, Building2, ChevronDown, HelpCircle, Field, Search, SlidersHorizontal, Wallet } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import {
  hotelSettingsAnchor,
  matchesHotelSetting,
  useHotelSettings,
  HotelSettingsInput,
  HotelSettingsSelect,
  type HotelSettingsGroup,
} from '@/shared/ui';
import { settingsGroups } from '../model/settings-navigation';
import styles from './owner-settings.module.css';

const icons = { hotel: Building2, operations: SlidersHorizontal, stay: Bed, finance: Wallet };

export function SettingsNavigation({ onShowGuide }: { onShowGuide?: () => void }) {
  const { t } = useConsoleText();
  const {
    items,
    search,
    setSearch,
    activeGroup,
    activeSection,
    setActiveSection,
    selectionScrollRef,
    select,
    scrollRef,
  } = useHotelSettings();
  const [expandedGroups, setExpandedGroups] = useState<Partial<Record<HotelSettingsGroup, boolean>>>({ general: true });
  useEffect(() => {
    setExpandedGroups((current) => (current[activeGroup] ? current : { ...current, [activeGroup]: true }));
  }, [activeGroup]);
  const linksRef = useRef<HTMLDivElement>(null);
  const visible = items.filter((item) => matchesHotelSetting(item.title, search));
  const visibleKey = visible
    .filter((item) => item.group === activeGroup)
    .map((item) => item.id)
    .join('|');
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const ids = visibleKey.split('|').filter(Boolean);
    let frame = 0;
    const update = () => {
      frame = 0;
      // A clicked section stays selected while the browser completes its scroll, including a clamped last item.
      if (selectionScrollRef.current) return;
      const top = scroller.getBoundingClientRect().top + 48;
      let current = ids[0] ?? '';
      for (const id of ids) {
        const section = document.getElementById(hotelSettingsAnchor(id));
        if (section && !section.hidden && section.getBoundingClientRect().top <= top) current = id;
      }
      setActiveSection(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const manualScroll = () => {
      if (selectionScrollRef.current) scroller.scrollTo({ top: scroller.scrollTop, behavior: 'instant' });
      selectionScrollRef.current = false;
      schedule();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, button, [role="combobox"], [role="checkbox"], [contenteditable="true"]'))
        return;
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) manualScroll();
    };
    schedule();
    scroller.addEventListener('scroll', schedule, { passive: true });
    scroller.addEventListener('wheel', manualScroll, { passive: true });
    scroller.addEventListener('touchstart', manualScroll, { passive: true });
    scroller.addEventListener('pointerdown', manualScroll, { passive: true });
    scroller.addEventListener('keydown', onKeyDown);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      scroller.removeEventListener('scroll', schedule);
      scroller.removeEventListener('wheel', manualScroll);
      scroller.removeEventListener('touchstart', manualScroll);
      scroller.removeEventListener('pointerdown', manualScroll);
      scroller.removeEventListener('keydown', onKeyDown);
    };
  }, [visibleKey, scrollRef, selectionScrollRef, setActiveSection]);
  useEffect(() => {
    const list = linksRef.current;
    const link = list?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!list || !link || link.getClientRects().length === 0) return;
    const frame = list.getBoundingClientRect();
    const bounds = link.getBoundingClientRect();
    let top = list.scrollTop;
    if (bounds.top < frame.top) top -= frame.top - bounds.top + 8;
    else if (bounds.bottom > frame.bottom) top += bounds.bottom - frame.bottom + 8;
    if (top !== list.scrollTop) {
      list.scrollTo({
        top,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    }
  }, [activeSection]);
  return (
    <nav className={styles.navigation} aria-label={t('Danh mục cài đặt')}>
      <div className={styles.search}>
        <HotelSettingsInput
          aria-label={t('Tìm nhanh quy định')}
          placeholder={t('Tìm nhanh quy định…')}
          startAdornment={<Search size={15} color="$muted" />}
          value={search}
          onChangeText={setSearch}
        />
      </div>
      <div className={styles.mobileNavigation}>
        <Field label={t('Đi tới cài đặt')}>
          {({ id, describedBy, invalid }) => (
            <HotelSettingsSelect
              id={id}
              accessibilityLabel={t('Đi tới cài đặt')}
              describedBy={describedBy}
              invalid={invalid}
              value={visible.some((item) => item.id === activeSection) ? activeSection : (visible[0]?.id ?? '')}
              options={visible.map((item) => ({ value: item.id, label: item.title }))}
              onValueChange={(id) => {
                const item = visible.find((entry) => entry.id === id);
                if (item) select(item.group, item.id);
              }}
              disabled={visible.length === 0}
            />
          )}
        </Field>
      </div>
      <div className={styles.navigationScroll} ref={linksRef}>
        <div className={styles.groups}>
          {settingsGroups.map((group) => {
            const members = visible.filter((item) => item.group === group.id);
            if (!members.length) return null;
            const Icon = icons[group.icon];
            const selected = activeGroup === group.id;
            const expanded = !!search.trim() || expandedGroups[group.id] === true;
            return (
              <div className={styles.navigationGroup} key={group.id}>
                <button
                  type="button"
                  className={styles.groupHeading}
                  aria-current={selected ? 'page' : undefined}
                  aria-expanded={expanded}
                  aria-controls={`settings-links-${group.id}`}
                  onClick={() => {
                    setExpandedGroups((current) => ({ ...current, [group.id]: selected ? !expanded : true }));
                    if (!selected) select(group.id);
                  }}
                >
                  <Icon size={16} color={selected ? '$primary' : '$muted'} />
                  <span>{t(group.title)}</span>
                  <span className={styles.groupChevron} aria-hidden="true">
                    <ChevronDown size={14} color={selected ? '$primary' : '$muted'} />
                  </span>
                </button>
                <div className={styles.links} id={`settings-links-${group.id}`} hidden={!expanded}>
                  {members.map((item) => (
                    <a
                      className={styles.navigationLink}
                      key={item.id}
                      href={`#${hotelSettingsAnchor(item.id)}`}
                      title={item.title}
                      aria-current={activeSection === item.id && selected ? 'location' : undefined}
                      onClick={(event) => {
                        event.preventDefault();
                        select(group.id, item.id);
                      }}
                    >
                      <span>{item.title}</span>
                    </a>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {search.trim() && visible.length === 0 && (
          <p className={styles.noResults} role="status">
            {t('Không tìm thấy cài đặt phù hợp.')}
          </p>
        )}
      </div>
      {onShowGuide && (
        <div className={styles.guide}>
          <button type="button" onClick={onShowGuide} className={styles.guideButton}>
            <HelpCircle size={16} color="$primary" />
            {t('Xem hướng dẫn nhanh')}
          </button>
        </div>
      )}
    </nav>
  );
}
