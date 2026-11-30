import { useState } from 'react';
import { Button, ChevronDown, ChoicePicker, Input, Text } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import { durationText } from '../model/duration-text';
import { baselineDraft, draftIsValid, suggestedThreshold, type StepDraft } from '../model/process-settings-draft';
import type { ProcessStandardRow } from '../model/process-standard-rows';
import styles from './process-standard-settings.module.css';

/** One step of the settings drawer: a summary line that opens into the step's standard and late-alert mark. */
export function ProcessSettingsStep({
  number,
  row,
  applied,
  open,
  focused,
  minimumSamples,
  tolerance,
  onToggle,
  onApply,
}: {
  number: number;
  row: ProcessStandardRow;
  /** What was already applied to the drawer's draft for this step, if anything. */
  applied: StepDraft | undefined;
  open: boolean;
  /** The step the reader came from; the card is brought into view. */
  focused: boolean;
  minimumSamples: string;
  tolerance: string;
  onToggle: () => void;
  onApply: (draft: StepDraft) => void;
}) {
  const { t } = useConsoleText();
  const baseline = baselineDraft(row);
  const shown = applied ?? baseline;
  const [edit, setEdit] = useState(shown);
  // The edit a press turned down; the problem shows until the edit changes.
  const [rejected, setRejected] = useState<string | null>(null);
  const suggestion = suggestedThreshold(row, minimumSamples, tolerance);
  const changed = JSON.stringify(edit) !== JSON.stringify(shown);
  const standardSeconds = shown.mode === 'MANUAL' ? Number(shown.standard) : row.seconds;
  return (
    <li
      className={styles.step}
      data-open={open}
      data-pending={applied != null}
      ref={(node) => {
        if (focused) node?.scrollIntoView({ block: 'center' });
      }}
    >
      <button type="button" className={styles.stepHead} aria-expanded={open} onClick={onToggle}>
        <span className={styles.stepNumber}>{number}</span>
        <span className={styles.stepTitle}>
          <strong>{row.label}</strong>
          {open ? (
            <small className={styles.measured}>{t('{0} lượt đo', row.sampleCount)}</small>
          ) : (
            <small>
              {row.hasStandard && standardSeconds != null
                ? t('Chuẩn {0}', durationText(standardSeconds, t))
                : t('Chưa có chuẩn')}
            </small>
          )}
        </span>
        {!open && (
          <span className={styles.stepSummary}>
            {row.hasStandard && (
              <span className={styles.modePill}>{shown.mode === 'AUTO' ? t('Tự động') : t('Thủ công')}</span>
            )}
            <span className={styles.threshold}>
              {t(
                'Mốc trễ: {0}',
                shown.threshold.trim() === '' ? t('Chưa đặt') : durationText(Number(shown.threshold), t),
              )}
            </span>
          </span>
        )}
        <span className={styles.chevron}>
          <ChevronDown size={16} color="$color" />
        </span>
      </button>
      {open && (
        <div className={styles.stepBody}>
          <div className={styles.fields}>
            <label className={styles.field}>
              <span>{t('Chuẩn')}</span>
              <Input
                value={
                  edit.mode === 'AUTO' || !row.hasStandard
                    ? row.hasStandard
                      ? durationText(row.seconds, t)
                      : '—'
                    : edit.standard
                }
                disabled={edit.mode === 'AUTO' || !row.hasStandard}
                onChangeText={(standard) => setEdit({ ...edit, standard })}
                inputMode="numeric"
                aria-label={t('Thời gian chuẩn của {0}, tính bằng giây', row.label)}
              />
            </label>
            <div className={styles.field}>
              <span>{t('Chế độ')}</span>
              <ChoicePicker
                label={t('Cách đặt thời gian chuẩn của {0}', row.label)}
                disabled={!row.hasStandard}
                value={edit.mode}
                options={[
                  { value: 'AUTO', label: t('Tự động') },
                  { value: 'MANUAL', label: t('Thủ công') },
                ]}
                onValueChange={(mode) =>
                  setEdit({
                    ...edit,
                    mode,
                    standard:
                      edit.standard || (row.seconds == null ? '' : String(Math.max(1, Math.round(row.seconds)))),
                  })
                }
              />
            </div>
            <label className={styles.field}>
              <span>{t('Mốc trễ')}</span>
              <span className={styles.withUnit}>
                <Input
                  value={edit.threshold}
                  placeholder={t('Chưa đặt')}
                  onChangeText={(threshold) => setEdit({ ...edit, threshold })}
                  inputMode="numeric"
                  aria-label={t('Mốc báo trễ của {0}, tính bằng giây', row.label)}
                />
                <span className={styles.unit}>{t('giây')}</span>
              </span>
            </label>
            <div className={styles.field}>
              <span>{t('Gợi ý')}</span>
              <Button
                intent="outline"
                disabled={suggestion == null}
                onPress={() => suggestion != null && setEdit({ ...edit, threshold: String(suggestion) })}
              >
                {t('Gợi ý')}
              </Button>
            </div>
          </div>
          <div className={styles.stepFoot}>
            {rejected === JSON.stringify(edit) && (
              <Text role="alert" color="$danger">
                {t('Nhập số giây hợp lệ, từ 1 trở lên.')}
              </Text>
            )}
            <Button
              disabled={!changed}
              onPress={() => {
                if (draftIsValid(edit, row)) onApply(edit);
                else setRejected(JSON.stringify(edit));
              }}
            >
              {t('Áp dụng')}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
