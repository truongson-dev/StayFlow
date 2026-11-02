import { importSheetColumnsMissing, type ImportReport, type ImportSource } from '@repo/entities/data-import';
import type { Message } from '@repo/shared/i18n';

/** Where the person is in the dialog. `reading` and `importing` are waiting screens; `done` follows a saved import. */
export type ImportStage = 'choose' | 'template' | 'upload' | 'reading' | 'preview' | 'importing' | 'done';

export interface ImportFlow {
  stage: ImportStage;
  source: ImportSource;
  /** The file chosen in the upload step; kept while the person looks at the preview so going back shows it again. */
  file: File | null;
  /** What the preview said; after a refused import, what the backend found when it checked the rows again. */
  report: ImportReport | null;
  /** The import the backend checked again and refused: nothing was saved. */
  refused: boolean;
  /** What the last import saved. */
  result: ImportReport | null;
}

export type ImportAction =
  | { type: 'source'; source: ImportSource }
  | { type: 'next' }
  | { type: 'back' }
  | { type: 'file'; file: File | null }
  | { type: 'reading' }
  | { type: 'readFailed' }
  | { type: 'previewed'; report: ImportReport }
  | { type: 'importing' }
  | { type: 'importFailed' }
  | { type: 'refused'; report: ImportReport }
  | { type: 'imported'; report: ImportReport };

export const initialImportFlow: ImportFlow = {
  stage: 'choose',
  source: 'TEMPLATE',
  file: null,
  report: null,
  refused: false,
  result: null,
};

/** The first screen of each way in: the template is downloaded first, a file from elsewhere is uploaded at once. */
const firstStage = (source: ImportSource): ImportStage => (source === 'TEMPLATE' ? 'template' : 'upload');

export function importFlowReducer(flow: ImportFlow, action: ImportAction): ImportFlow {
  switch (action.type) {
    case 'source':
      return flow.stage === 'choose' ? { ...flow, source: action.source } : flow;
    case 'next':
      if (flow.stage === 'choose') return { ...flow, stage: firstStage(flow.source) };
      return flow.stage === 'template' ? { ...flow, stage: 'upload' } : flow;
    case 'back':
      if (flow.stage === 'template') return { ...flow, stage: 'choose' };
      if (flow.stage === 'upload') return { ...flow, stage: flow.source === 'TEMPLATE' ? 'template' : 'choose' };
      return flow.stage === 'preview' ? { ...flow, stage: 'upload', report: null, refused: false } : flow;
    case 'file':
      return flow.stage === 'upload' ? { ...flow, file: action.file } : flow;
    case 'reading':
      return flow.stage === 'upload' ? { ...flow, stage: 'reading' } : flow;
    case 'readFailed':
      return flow.stage === 'reading' ? { ...flow, stage: 'upload' } : flow;
    case 'previewed':
      return flow.stage === 'reading' ? { ...flow, stage: 'preview', report: action.report, refused: false } : flow;
    case 'importing':
      return flow.stage === 'preview' ? { ...flow, stage: 'importing' } : flow;
    case 'importFailed':
      return flow.stage === 'importing' ? { ...flow, stage: 'preview' } : flow;
    case 'refused':
      return flow.stage === 'importing' ? { ...flow, stage: 'preview', report: action.report, refused: true } : flow;
    case 'imported':
      return flow.stage === 'importing' ? { ...flow, stage: 'done', result: action.report } : flow;
  }
}

/** Step names under the progress bar: they differ by way in because a file from elsewhere has no template to fetch. */
export const importStepLabels: Readonly<Record<ImportSource, readonly Message[]>> = {
  TEMPLATE: [{ key: 'Tải file mẫu' }, { key: 'Tải file lên' }, { key: 'Xem trước' }, { key: 'Nhập' }],
  EXTERNAL: [{ key: 'Tải file lên' }, { key: 'Đọc file' }, { key: 'Xem trước' }, { key: 'Nhập' }],
};

/** The 1-based step in progress; one past the last when everything is done so every step shows its check. */
export function importStep({ stage, source }: Pick<ImportFlow, 'stage' | 'source'>): number {
  switch (stage) {
    case 'choose':
      return 0;
    case 'template':
      return 1;
    case 'upload':
      return source === 'TEMPLATE' ? 2 : 1;
    case 'reading':
      return 2;
    case 'preview':
      return 3;
    case 'importing':
      return 4;
    case 'done':
      return 5;
  }
}

/** Rows the final button imports: every row to add or change, whatever the other rows did. */
export const rowsToImport = (report: ImportReport) => report.rows.length;

/** A waiting screen cannot be left; the others can. Closing mid-import would hide whether anything was saved. */
export const isWaiting = (stage: ImportStage) => stage === 'reading' || stage === 'importing';

/**
 * Whether the preview offers the file of what was read. Only a file from another system lacks the data StayFlow needs,
 * and only when something was refused or a whole sheet was left out for a missing column. After a refused import the
 * report holds just the rows that were confirmed, so it would give back a file that is not what the person uploaded.
 */
export function offersReadFile({
  source,
  report,
  refused,
}: Pick<ImportFlow, 'source' | 'report' | 'refused'>): boolean {
  if (source !== 'EXTERNAL' || !report || refused) return false;
  return report.error > 0 || report.skipped.some((sheet) => sheet.code === importSheetColumnsMissing);
}
