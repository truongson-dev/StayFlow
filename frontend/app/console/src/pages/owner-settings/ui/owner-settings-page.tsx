import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Text } from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import type { Accommodation } from '@repo/entities/property';
import type { PmsHoldTarget } from '@repo/entities/pms';
import { AccommodationEditor } from '@/widgets/accommodation-editor';
import { BusinessPolicyEditor, type BusinessPolicyRights } from '@/widgets/business-policy-editor';
import { DataImportDialog } from '@/widgets/data-import-dialog';
import { PmsModeSwitch } from '@/widgets/pms-mode-switch';
import { useConsoleText } from '@/shared/i18n';
import {
  HotelSettingsProvider,
  HotelSettingsSection,
  hotelSettingsAnchor,
  useHotelSettings,
  matchesHotelSetting,
} from '@/shared/ui';
import { SettingsNavigation } from './settings-navigation';
import styles from './owner-settings.module.css';

/**
 * Hotel settings for the Owner (`/owner/settings`) and for granted Staff (`/hotel/settings`). The app passes the
 * rights it derived from permission codes. Each mounted section registers in the Console directory.
 * The app supplies the existing permission and PMS-mode decisions without the page inferring business rights.
 */
export function OwnerSettingsPage({
  accommodationId,
  accommodation,
  canEditAccommodation,
  canSwitchPms,
  canImportData,
  policyRights,
  canReadPolicies,
  canOpenHold,
  onOpenHold,
  onShowGuide,
  ...deps
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
  /** Absent when the viewer may not read the hotel record. */
  accommodation?: Accommodation;
  canEditAccommodation: boolean;
  canSwitchPms: boolean;
  canImportData: boolean;
  canReadPolicies: boolean;
  /** The records the PMS switch's blocking list opens; the app decides which ones this viewer may read and where they live. */
  canOpenHold: (target: PmsHoldTarget) => boolean;
  onOpenHold: (target: PmsHoldTarget) => void;
  onShowGuide?: () => void;
  policyRights: BusinessPolicyRights;
}) {
  const { t } = useConsoleText();
  const [importing, setImporting] = useState(false);
  return (
    <HotelSettingsProvider>
      <SettingsWorkspace onShowGuide={onShowGuide}>
        {accommodation && (
          <AccommodationEditor {...deps} accommodation={accommodation} readOnly={!canEditAccommodation} />
        )}
        {accommodation && canSwitchPms && (
          <PmsModeSwitch {...deps} accommodation={accommodation} canOpenHold={canOpenHold} onOpenHold={onOpenHold} />
        )}
        {canImportData && (
          <HotelSettingsSection
            id="import"
            group="general"
            title={t('Nhập dữ liệu')}
            description={t('Nhập hàng loạt tầng, hạng phòng, phòng, mặt hàng và nhà cung cấp từ file Excel.')}
          >
            <Text muted>{t('Tầng, hạng phòng, phòng, mặt hàng, nhà cung cấp')}</Text>
            <Button intent="outline" alignSelf="flex-start" onPress={() => setImporting(true)}>
              {t('Import Excel')}
            </Button>
          </HotelSettingsSection>
        )}
        {canReadPolicies && <BusinessPolicyEditor {...deps} accommodationId={accommodationId} rights={policyRights} />}
      </SettingsWorkspace>
      {importing && (
        <DataImportDialog
          client={deps.client}
          sessionScope={deps.sessionScope}
          accommodationId={accommodationId}
          onClose={() => setImporting(false)}
        />
      )}
    </HotelSettingsProvider>
  );
}

function SettingsWorkspace({ children, onShowGuide }: { children: ReactNode; onShowGuide?: () => void }) {
  const { t } = useConsoleText();
  const { activeGroup, selection, scrollRef, items, search } = useHotelSettings();
  const previousGroup = useRef(activeGroup);
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const target =
      selection.group === activeGroup && selection.sectionId
        ? document.getElementById(hotelSettingsAnchor(selection.sectionId))
        : null;
    const top =
      target && !target.hidden
        ? scroller.scrollTop + target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24
        : 0;
    const changedGroup = previousGroup.current !== activeGroup;
    previousGroup.current = activeGroup;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollTo({ top, behavior: changedGroup || reducedMotion ? 'instant' : 'smooth' });
  }, [activeGroup, selection, scrollRef]);
  return (
    <div className={styles.layout}>
      <SettingsNavigation onShowGuide={onShowGuide} />
      <div className={styles.scrollArea} ref={scrollRef} data-settings-group={activeGroup}>
        <div className={styles.form}>
          {items.length > 0 && search.trim() && !items.some((item) => matchesHotelSetting(item.title, search)) && (
            <p className={styles.noResults} role="status">
              {t('Không tìm thấy cài đặt phù hợp.')}
            </p>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
