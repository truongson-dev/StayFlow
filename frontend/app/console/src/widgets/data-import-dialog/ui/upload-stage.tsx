import { useRef, useState, type DragEvent } from 'react';
import { Button, Text, XStack, YStack } from '@di/ui';
import { IMPORT_MAX_FILE_BYTES, type ImportSource } from '@repo/entities/data-import';
import { toMegabytes } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { StageHeading } from './stage-heading';
import styles from './upload-stage.module.css';

const XLSX_TYPES = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** A file from the dialog's point of view: what it is called and how big, for the line under the picker. */
const sizeText = (file: File) => (file.size < 1024 ? '1 KB' : `${Math.max(1, Math.round(file.size / 1024))} KB`);

/**
 * The file picker: a drop area and a button. It only hands the chosen file up; whether it is a spreadsheet of an
 * acceptable size is judged when the person goes on, with a clear message, never by locking the button.
 */
export function UploadStage({
  source,
  file,
  onFile,
}: {
  source: ImportSource;
  file: File | null;
  onFile: (file: File | null) => void;
}) {
  const { t } = useConsoleText();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const choose = () => input.current?.click();
  const drop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    onFile(event.dataTransfer.files[0] ?? null);
  };
  return (
    <YStack gap={16} alignItems="center">
      <StageHeading scene="upload" title={t('Tải file lên')}>
        {source === 'TEMPLATE'
          ? t('Chọn file Excel đã điền xong từ bước trước.')
          : t('Chọn file Excel xuất từ hệ thống khác. StayFlow sẽ tự đọc các cột.')}
      </StageHeading>
      <div
        className={styles.drop}
        data-dragging={dragging || undefined}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
      >
        <input
          ref={input}
          hidden
          type="file"
          accept={XLSX_TYPES}
          aria-label={t('File Excel')}
          onChange={(event) => {
            onFile(event.target.files?.[0] ?? null);
            // The same file chosen again must still raise a change.
            event.target.value = '';
          }}
        />
        {file ? (
          <XStack alignItems="center" gap={12} flexWrap="wrap" justifyContent="center" minWidth={0}>
            <YStack gap={2} minWidth={0} alignItems="center">
              <Text fontWeight="600" style={{ overflowWrap: 'anywhere' }} textAlign="center">
                {file.name}
              </Text>
              <Text muted fontSize={13}>
                {sizeText(file)}
              </Text>
            </YStack>
            <Button intent="outline" onPress={choose}>
              {t('Chọn file khác')}
            </Button>
          </XStack>
        ) : (
          <YStack alignItems="center" gap={10}>
            <Text muted fontSize={13} textAlign="center">
              {t('Kéo file Excel (.xlsx) vào đây hoặc')}
            </Text>
            <Button intent="outline" onPress={choose}>
              {t('Chọn file')}
            </Button>
          </YStack>
        )}
      </div>
      <Text muted fontSize={12} lineHeight={18} textAlign="center">
        {t('Tối đa {0} MB và 1.000 dòng mỗi lần nhập.', toMegabytes(IMPORT_MAX_FILE_BYTES))}
      </Text>
    </YStack>
  );
}
