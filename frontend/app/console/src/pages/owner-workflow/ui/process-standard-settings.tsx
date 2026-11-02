import { useMemo, useState } from 'react';
import { Button, Input, Search, Settings, ToastNotice } from '@di/ui';
import { DesktopOverlay, DesktopOverlayClose, SelectField } from '@di/ui/desktop.web';
import type { ProcessMonitoringThreshold } from '@repo/entities/configuration';
import type { HttpClient } from '@repo/shared/api';
import { requestError } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import {
  draftHasChange,
  settingsKey,
  standardChange,
  thresholdChange,
  type StepDraft,
} from '../model/process-settings-draft';
import type { ProcessStandardGroup } from '../model/process-standard-rows';
import { useProcessStandardSave } from '../model/use-process-standard-save';
import { useProcessThresholdSave } from '../model/use-process-threshold-save';
import { ProcessSettingsStep } from './process-settings-step';
import styles from './process-standard-settings.module.css';

/** What the "Gợi ý" button starts from: the runs a standard needs at the least and the extra before a run is a violation. */
const SUGGESTED_MINIMUM_RUNS = '20';
const SUGGESTED_TOLERANCE_PERCENT = '20';

/** A step the settings open on: the drawer shows its process and opens its card. */
export interface ProcessSettingsTarget {
  processId: string;
  elementId: string;
}

interface Scope {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}

interface ProcessStandardSettingsProps extends Scope {
  groups: ProcessStandardGroup[];
  /** The stored `process.monitoring` policy the late-alert marks are kept in; absent while it loads. */
  policy: { stored?: boolean; value?: { revision: number; entries: ProcessMonitoringThreshold[] } | null } | undefined;
  policyFailed: boolean;
  retryPolicy: () => void;
  /** Span the measured means come from, such as "trong 7 ngày qua". */
  windowLabel: string;
  open: boolean;
  target?: ProcessSettingsTarget;
  onOpenChange: (open: boolean) => void;
}

/** The one place for the hotel's step settings: the standard each step is judged by and the mark it is alerted late at. */
export function ProcessStandardSettings({ open, onOpenChange, ...rest }: ProcessStandardSettingsProps) {
  const { t } = useConsoleText();
  return (
    <>
      <Button intent="outline" aria-label={t('Cài đặt các bước')} onPress={() => onOpenChange(true)}>
        <Settings size={16} color="$color" />
      </Button>
      {open && <ProcessSettingsDrawer {...rest} onClose={() => onOpenChange(false)} />}
    </>
  );
}

function ProcessSettingsDrawer({
  groups,
  policy,
  policyFailed,
  retryPolicy,
  windowLabel,
  target,
  onClose,
  ...scope
}: Omit<ProcessStandardSettingsProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const { t, message } = useConsoleText();
  const thresholds = useProcessThresholdSave({ ...scope, policy });
  const saveStandard = useProcessStandardSave(scope);
  const shown = groups.filter((group) => group.rows.length);
  const [processId, setProcessId] = useState(
    shown.find((group) => group.processId === target?.processId)?.processId ?? shown[0]?.processId,
  );
  const [openKey, setOpenKey] = useState<string | undefined>(
    target ? settingsKey(target.processId, target.elementId) : undefined,
  );
  const [minimumSamples, setMinimumSamples] = useState(SUGGESTED_MINIMUM_RUNS);
  const [tolerance, setTolerance] = useState(SUGGESTED_TOLERANCE_PERCENT);
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<string, StepDraft>>({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const group = shown.find((item) => item.processId === processId) ?? shown[0];
  const rowOf = useMemo(
    () =>
      new Map(
        shown.flatMap((item) =>
          item.rows.map((row) => [settingsKey(item.processId, row.elementId), { group: item, row }] as const),
        ),
      ),
    [shown],
  );
  const pending = Object.keys(drafts).filter((key) => rowOf.has(key));

  const apply = (key: string, draft: StepDraft) => {
    const entry = rowOf.get(key);
    if (!entry) return;
    setDrafts((current) => {
      const next = { ...current };
      if (draftHasChange(draft, entry.row)) next[key] = draft;
      else delete next[key];
      return next;
    });
    setOpenKey(undefined);
  };

  const submit = async () => {
    setSaving(true);
    setFailure(null);
    const marks = pending.flatMap((key) => {
      const entry = rowOf.get(key)!;
      const seconds = thresholdChange(drafts[key]!, entry.row);
      return seconds == null
        ? []
        : [
            {
              key,
              entry: {
                processId: entry.group.processId,
                processVersion: entry.group.processVersion,
                elementId: entry.row.elementId,
                thresholdSeconds: seconds,
              },
            },
          ];
    });
    const jobs: { keys: string[]; run: () => Promise<unknown> }[] = pending.flatMap((key) => {
      const entry = rowOf.get(key)!;
      const change = standardChange(drafts[key]!, entry.row);
      return change
        ? [
            {
              keys: [key],
              run: () =>
                saveStandard({
                  processId: entry.group.processId,
                  input: {
                    processVersion: entry.group.processVersion,
                    elementId: entry.row.elementId,
                    metricType: 'PROCESSING',
                    ...change,
                  },
                }),
            },
          ]
        : [];
    });
    if (marks.length)
      jobs.push({ keys: marks.map((mark) => mark.key), run: () => thresholds.save(marks.map((mark) => mark.entry)) });
    const results = await Promise.allSettled(jobs.map((job) => job.run()));
    const failed = new Set(results.flatMap((result, index) => (result.status === 'rejected' ? jobs[index]!.keys : [])));
    const reason = results.find((result) => result.status === 'rejected');
    setSaving(false);
    if (!reason) {
      onClose();
      return;
    }
    // Saved steps leave the draft; the rest stay for another try, on a policy read again in case its revision moved.
    setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([key]) => failed.has(key))));
    setFailure(reason.status === 'rejected' ? reason.reason : null);
    retryPolicy();
  };

  const needle = search.trim().toLocaleLowerCase('vi');
  const rows = (group?.rows ?? []).filter((row) => row.label.toLocaleLowerCase('vi').includes(needle));
  return (
    <DesktopOverlay
      size="record"
      showClose
      title={t('Cài đặt các bước')}
      isDirty={pending.length > 0}
      closeDisabled={saving}
      onClose={onClose}
      footer={
        <DesktopOverlayClose intent="outline" disabled={saving} onPress={onClose}>
          {t('Hủy')}
        </DesktopOverlayClose>
      }
      primaryAction={
        <Button disabled={!pending.length || saving || (!policy && !!pending.length)} onPress={() => void submit()}>
          {saving ? t('Đang lưu…') : t('Lưu thay đổi')}
        </Button>
      }
    >
      {group ? (
        <div className={styles.body}>
          {policyFailed && (
            <ToastNotice tone="error" action={{ label: t('Thử lại'), onPress: retryPolicy }}>
              {t('Chưa tải được mốc báo trễ.')}
            </ToastNotice>
          )}
          <div className={styles.processHead}>
            {shown.length > 1 ? (
              <SelectField
                appearance="popover"
                value={group.processId}
                accessibilityLabel={t('Chọn quy trình')}
                options={shown.map((item) => ({ value: item.processId, label: item.name }))}
                onValueChange={(next) => {
                  setProcessId(next);
                  setOpenKey(undefined);
                }}
              />
            ) : (
              <h3>{group.name}</h3>
            )}
            <small>{t('Số liệu {0}', windowLabel)}</small>
          </div>
          <label className={styles.search}>
            <Search size={16} color="$muted" />
            <Input
              appearance="embedded"
              aria-label={t('Tìm bước')}
              placeholder={t('Tìm bước…')}
              value={search}
              onChangeText={setSearch}
            />
          </label>
          <ul className={styles.steps}>
            {rows.map((row) => {
              const key = settingsKey(group.processId, row.elementId);
              return (
                <ProcessSettingsStep
                  key={`${key}:${row.manual}:${row.seconds}:${row.thresholdSeconds}:${drafts[key] ? 'draft' : ''}`}
                  number={(group?.rows ?? []).indexOf(row) + 1}
                  row={row}
                  applied={drafts[key]}
                  open={openKey === key}
                  focused={target != null && key === settingsKey(target.processId, target.elementId)}
                  minimumSamples={minimumSamples}
                  tolerance={tolerance}
                  onToggle={() => setOpenKey(openKey === key ? undefined : key)}
                  onApply={(draft) => apply(key, draft)}
                />
              );
            })}
          </ul>
          {!rows.length && <p className={styles.note}>{t('Không có bước nào khớp.')}</p>}
          <div className={styles.limits}>
            <span>{t('Nút Gợi ý tính mốc trễ từ thời gian trung bình:')}</span>
            <span className={styles.limitLine}>
              {t('cần ít nhất')}
              <span className={styles.limitInput}>
                <Input
                  value={minimumSamples}
                  onChangeText={setMinimumSamples}
                  inputMode="numeric"
                  aria-label={t('Số lượt đo tối thiểu để gợi ý')}
                />
              </span>
              {t('lượt, cộng thêm')}
              <span className={styles.limitInput}>
                <Input
                  value={tolerance}
                  onChangeText={setTolerance}
                  inputMode="decimal"
                  aria-label={t('Phần trăm cộng thêm khi gợi ý')}
                />
              </span>
              %
            </span>
          </div>
          {failure != null && <ToastNotice tone="error">{message(requestError(failure))}</ToastNotice>}
        </div>
      ) : (
        <p className={styles.note}>{t('Chưa có bước nào có số liệu.')}</p>
      )}
    </DesktopOverlay>
  );
}
