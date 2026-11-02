import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { Button, Download, Info, Text, XStack, YStack } from '@di/ui';
import {
  importRowReason,
  importSheetNotAllowed,
  importSheetTitle,
  type ImportReport,
  type ImportRowError,
} from '@repo/entities/data-import';
import { useConsoleText } from '@/shared/i18n';

type Tone = 'add' | 'change' | 'error';

const tones = {
  add: {
    background: '$desktopSuccessSurface',
    border: '$desktopSuccessSurface',
    color: '$operationsSuccessTextThemed',
  },
  change: { background: '$operationsInfoSurfaceThemed', border: '$operationsInfoSurfaceThemed', color: '$primary' },
  error: { background: '$desktopDangerSurface', border: '$desktopDangerSurface', color: '$operationsDangerTextThemed' },
} as const;

function Count({ tone, label, value }: { tone: Tone; label: string; value: number }) {
  const look = tones[tone];
  return (
    <YStack
      flex={1}
      flexBasis={150}
      minWidth={0}
      gap={4}
      padding={16}
      borderRadius={12}
      borderWidth={1}
      backgroundColor={look.background}
      borderColor={look.border}
    >
      <Text fontSize={14} lineHeight={20} fontWeight="600" color={look.color}>
        {label}
      </Text>
      <Text
        fontSize={28}
        lineHeight={34}
        fontWeight="700"
        color={look.color}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {value}
      </Text>
    </YStack>
  );
}

/**
 * What an import would do, before anything is saved: rows to add, rows to change, rows with a reason they cannot be
 * imported. After a refused import the same screen shows what the backend found when it checked again.
 */
export function PreviewStage({
  report,
  refused,
  readFile,
}: {
  report: ImportReport;
  refused: boolean;
  /** Offers the file of what was read, to complete and upload again; absent when the preview has nothing to complete. */
  readFile?: { downloading: boolean; onDownload: () => void };
}) {
  const { t, message } = useConsoleText();
  const reasonOf = (error: ImportRowError) => message(importRowReason(error, message));
  const unlisted = report.error - report.errors.length;
  const notAllowed = report.skipped.filter((sheet) => sheet.code === importSheetNotAllowed);
  const unusable = report.skipped.filter((sheet) => sheet.code !== importSheetNotAllowed);
  const names = (sheets: ImportReport['skipped']) => sheets.map((sheet) => sheet.name).join(', ');
  return (
    <YStack gap={16} minWidth={0}>
      <YStack gap={4}>
        <Text role="heading" aria-level={3} fontSize={24} lineHeight={30} fontWeight="700">
          {t('Xem trước')}
        </Text>
        <Text muted fontSize={14} lineHeight={22}>
          {refused
            ? t('Dữ liệu vừa thay đổi nên chưa nhập được và chưa có gì được lưu. Kiểm tra lại các dòng lỗi bên dưới.')
            : t('Kiểm tra trước khi nhập. Chưa có gì được lưu.')}
        </Text>
      </YStack>
      <XStack gap={16} flexWrap="wrap" minWidth={0}>
        <Count tone="add" label={t('Thêm mới')} value={report.add} />
        <Count tone="change" label={t('Cập nhật')} value={report.change} />
        <Count tone="error" label={t('Có lỗi')} value={report.error} />
      </XStack>
      {readFile && (
        <XStack
          gap={12}
          paddingHorizontal={16}
          paddingVertical={12}
          borderRadius="$field"
          alignItems="center"
          justifyContent="space-between"
          flexWrap="wrap"
          minWidth={0}
          backgroundColor="$operationsInfoSurfaceThemed"
        >
          <XStack flex={1} flexBasis={240} minWidth={0} gap={10} alignItems="center">
            <Info size={18} color="$actionTextThemed" />
            <Text flex={1} minWidth={0} fontSize={14} lineHeight={22}>
              {t('Thiếu dữ liệu? Tải file đã đọc, điền các ô tô màu rồi tải lên lại.')}
            </Text>
          </XStack>
          <Button intent="outline" disabled={readFile.downloading} onPress={readFile.onDownload}>
            <Download size={16} color="$actionTextThemed" />
            {readFile.downloading ? t('Đang tải…') : t('Tải file đã đọc')}
          </Button>
        </XStack>
      )}
      {report.errors.length > 0 && (
        <YStack gap={8} minWidth={0}>
          <DataTable
            fit
            dense
            appearance="soft"
            label={t('Các dòng có lỗi')}
            rows={report.errors}
            rowKey={(error) => `${error.sheet}:${error.row}:${error.code}:${error.column ?? ''}`}
            columns={[
              {
                key: 'sheet',
                title: t('Sheet'),
                width: 100,
                minWidth: 100,
                render: (error) => <Text>{message(importSheetTitle(error.sheet))}</Text>,
              },
              {
                key: 'row',
                title: t('Dòng'),
                width: 56,
                minWidth: 56,
                render: (error) => <Text>{error.row}</Text>,
              },
              {
                key: 'reason',
                title: t('Lỗi'),
                width: 120,
                minWidth: 120,
                render: (error) => <Text style={{ overflowWrap: 'anywhere' }}>{reasonOf(error)}</Text>,
              },
            ]}
          />
          {unlisted > 0 && (
            <Text muted fontSize={13}>
              {t('Đang hiển thị {0} lỗi đầu tiên trong tổng số {1} lỗi.', report.errors.length, report.error)}
            </Text>
          )}
        </YStack>
      )}
      {report.unchanged > 0 && (
        <Text muted fontSize={13} lineHeight={20}>
          {t('{0} dòng giống hệt dữ liệu hiện có nên không cần nhập.', report.unchanged)}
        </Text>
      )}
      {notAllowed.length > 0 && (
        <Text muted fontSize={13} lineHeight={20}>
          {t('Không nhập sheet {0} vì tài khoản hoặc gói hiện tại chưa cho phép.', names(notAllowed))}
        </Text>
      )}
      {unusable.length > 0 && (
        <Text muted fontSize={13} lineHeight={20}>
          {t('Bỏ qua sheet không dùng được: {0}.', names(unusable))}
        </Text>
      )}
    </YStack>
  );
}
