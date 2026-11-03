import { useEffect, useReducer, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, ToastNotice, WizardPanel, WizardSteps, XStack, YStack } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { IMPORT_MAX_FILE_BYTES } from '@repo/entities/data-import';
import { roomRateKeys } from '@repo/entities/pricing';
import { inventoryKeys } from '@repo/entities/inventory';
import { propertyKeys } from '@repo/entities/property';
import {
  applyImportMutationOptions,
  downloadImportTemplateMutationOptions,
  downloadReadFileMutationOptions,
  previewImportMutationOptions,
} from '@repo/features/import-hotel-data';
import type { HttpClient } from '@repo/shared/api';
import { useConsoleText } from '@/shared/i18n';
import { saveConsoleFile } from '@/shared/platform';
import { requestError } from '@/shared/lib';
import {
  importFlowReducer,
  importStep,
  importStepLabels,
  initialImportFlow,
  isWaiting,
  offersReadFile,
  rowsToImport,
  type ImportStage,
} from '../model/import-flow';
import { ChooseStage } from './choose-stage';
import { DoneStage } from './done-stage';
import { PreviewStage } from './preview-stage';
import { TemplateStage } from './template-stage';
import { UploadStage } from './upload-stage';
import { WaitingStage } from './waiting-stage';

const CHOICE_WIDTH = 640;
const STEP_WIDTH = 840;
/** Which way the dialog moved, so a screen eases in from the side it came from. */
const order: readonly ImportStage[] = ['choose', 'template', 'upload', 'reading', 'preview', 'importing', 'done'];

/**
 * Bulk entry of a hotel's catalog (floors, room types with prices, rooms, items, suppliers) from an Excel file, for a
 * hotel whose PMS is StayFlow. Two ways in: fill the template StayFlow fills with the hotel's data, or bring a file from
 * another system. Either way the file is read and judged first (nothing is saved), shown as rows to add, change and
 * rows with a reason, and only then imported.
 */
export function DataImportDialog({
  client,
  sessionScope,
  accommodationId,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const [flow, dispatch] = useReducer(importFlowReducer, initialImportFlow);
  const [notice, setNotice] = useState<{ text: string; id: number; stage: ImportStage } | null>(null);
  const dependencies = { client, accommodationId };
  const template = useMutation(downloadImportTemplateMutationOptions(dependencies));
  const preview = useMutation(previewImportMutationOptions(dependencies));
  const apply = useMutation(applyImportMutationOptions(dependencies));
  const readFile = useMutation(downloadReadFileMutationOptions(dependencies));
  const previous = useRef(0);
  const rank = order.indexOf(flow.stage);
  const direction = rank >= previous.current ? 1 : -1;
  useEffect(() => {
    previous.current = rank;
  }, [rank]);
  // A notice belongs to the screen it was raised on: moving to another screen leaves it behind.
  const tell = (text: string, stage: ImportStage = flow.stage) =>
    setNotice((last) => ({ text, id: (last?.id ?? 0) + 1, stage }));
  // A failed call returns to the screen before it, where the notice is shown.
  const fail = (error: unknown, stage?: ImportStage) => tell(message(requestError(error)), stage);

  const download = () =>
    template.mutate(undefined, {
      onSuccess: ({ blob, filename }) => saveConsoleFile(blob, filename),
      onError: (error) => fail(error),
    });

  // The preview stays as it is whether the file arrives or not; a failure is shown on it and can be tried again.
  const downloadRead = () => {
    const report = flow.report;
    if (!report) return;
    readFile.mutate(report.readRows, {
      onSuccess: ({ blob, filename }) => saveConsoleFile(blob, filename),
      onError: () => tell(t('Chưa tải được file đã đọc. Vui lòng thử lại.')),
    });
  };

  const read = () => {
    const file = flow.file;
    if (!file) return tell(t('Hãy chọn một file Excel (.xlsx) để tải lên.'));
    if (!file.name.toLowerCase().endsWith('.xlsx'))
      return tell(t('File phải là Excel đuôi .xlsx. Nếu file là .xls hoặc .csv, hãy mở rồi lưu lại thành .xlsx.'));
    if (file.size === 0) return tell(t('File này không có nội dung.'));
    if (file.size > IMPORT_MAX_FILE_BYTES)
      return tell(t('Tệp quá lớn. Dung lượng tối đa là {0} MB.', IMPORT_MAX_FILE_BYTES / (1024 * 1024)));
    dispatch({ type: 'reading' });
    preview.mutate(
      { file, source: flow.source },
      {
        onSuccess: (report) => dispatch({ type: 'previewed', report }),
        onError: (error) => {
          dispatch({ type: 'readFailed' });
          fail(error, 'upload');
        },
      },
    );
  };

  const save = () => {
    const report = flow.report;
    if (!report) return;
    if (rowsToImport(report) === 0)
      return tell(t('Không có dòng nào để nhập. Hãy sửa các dòng lỗi trong file rồi tải lên lại.'));
    dispatch({ type: 'importing' });
    apply.mutate(report.rows, {
      onSuccess: (result) => {
        if (!result.applied) return dispatch({ type: 'refused', report: result });
        void Promise.all([
          queryClient.invalidateQueries({ queryKey: propertyKeys.floorLists(sessionScope, accommodationId) }),
          queryClient.invalidateQueries({ queryKey: propertyKeys.roomTypeLists(sessionScope, accommodationId) }),
          queryClient.invalidateQueries({ queryKey: propertyKeys.roomLists(sessionScope, accommodationId) }),
          queryClient.invalidateQueries({ queryKey: roomRateKeys.all(sessionScope, accommodationId) }),
          queryClient.invalidateQueries({ queryKey: inventoryKeys.scope(sessionScope, accommodationId) }),
        ]);
        dispatch({ type: 'imported', report: result });
      },
      onError: (error) => {
        dispatch({ type: 'importFailed' });
        fail(error, 'preview');
      },
    });
  };

  const waiting = isWaiting(flow.stage);
  const step = importStep(flow);
  const back = () => dispatch({ type: 'back' });
  const footer =
    flow.stage === 'choose' ? (
      <>
        <Button intent="outline" onPress={onClose}>
          {t('Hủy')}
        </Button>
        <Button onPress={() => dispatch({ type: 'next' })}>{t('Tiếp tục')}</Button>
      </>
    ) : flow.stage === 'template' ? (
      <>
        <Button intent="outline" onPress={back}>
          {t('Quay lại')}
        </Button>
        <Button onPress={() => dispatch({ type: 'next' })}>{t('Tiếp tục')}</Button>
      </>
    ) : flow.stage === 'upload' ? (
      <>
        <Button intent="outline" onPress={back}>
          {t('Quay lại')}
        </Button>
        <Button onPress={read}>{t('Tiếp tục')}</Button>
      </>
    ) : flow.stage === 'preview' && flow.report ? (
      <>
        <Button intent="outline" onPress={back}>
          {t('Quay lại')}
        </Button>
        <Button onPress={save}>{t('Nhập {0} dòng', rowsToImport(flow.report))}</Button>
      </>
    ) : flow.stage === 'done' ? (
      <Button onPress={onClose}>{t('Xong')}</Button>
    ) : null;

  return (
    <DesktopOverlay
      mode="dialog"
      showClose
      title={t('Nhập dữ liệu khách sạn')}
      subtitle={flow.stage === 'choose' ? t('Bạn muốn nhập theo cách nào?') : undefined}
      dialogWidth={flow.stage === 'choose' ? CHOICE_WIDTH : STEP_WIDTH}
      closeDisabled={waiting}
      contentGap={20}
      onClose={onClose}
      footer={
        footer && (
          <XStack flex={1} minWidth={0} gap={12} flexWrap="wrap" justifyContent="space-between">
            {footer}
          </XStack>
        )
      }
    >
      {notice?.stage === flow.stage && (
        <ToastNotice tone="error" eventKey={notice.id}>
          {notice.text}
        </ToastNotice>
      )}
      {step > 0 && (
        <WizardSteps
          readOnly
          animated
          compact
          labels={importStepLabels[flow.source].map(message)}
          step={step}
          onChange={() => undefined}
        />
      )}
      <WizardPanel step={flow.stage} direction={direction}>
        <YStack minWidth={0} paddingBottom={4}>
          {flow.stage === 'choose' && (
            <ChooseStage source={flow.source} onChange={(source) => dispatch({ type: 'source', source })} />
          )}
          {flow.stage === 'template' && <TemplateStage downloading={template.isPending} onDownload={download} />}
          {flow.stage === 'upload' && (
            <UploadStage
              source={flow.source}
              file={flow.file}
              onFile={(file) => {
                setNotice(null);
                dispatch({ type: 'file', file });
              }}
            />
          )}
          {(flow.stage === 'reading' || flow.stage === 'importing') && (
            <WaitingStage kind={flow.stage} source={flow.source} />
          )}
          {flow.stage === 'preview' && flow.report && (
            <PreviewStage
              report={flow.report}
              refused={flow.refused}
              readFile={
                offersReadFile(flow) ? { downloading: readFile.isPending, onDownload: downloadRead } : undefined
              }
            />
          )}
          {flow.stage === 'done' && flow.result && <DoneStage result={flow.result} />}
        </YStack>
      </WizardPanel>
    </DesktopOverlay>
  );
}
