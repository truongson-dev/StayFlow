import { describe, expect, it } from 'vitest';
import type { ImportReport } from '@repo/entities/data-import';
import {
  importFlowReducer,
  importStep,
  importStepLabels,
  initialImportFlow,
  isWaiting,
  offersReadFile,
  rowsToImport,
  type ImportAction,
  type ImportFlow,
} from './import-flow';

const report: ImportReport = {
  applied: false,
  add: 2,
  change: 1,
  unchanged: 0,
  error: 1,
  errors: [{ sheet: 'ROOMS', row: 4, code: 'DATA_IMPORT_REFERENCE_MISSING' }],
  rows: [
    { sheet: 'FLOORS', number: 2, cells: { FLOOR_CODE: 'T1' } },
    { sheet: 'FLOORS', number: 3, cells: { FLOOR_CODE: 'T2' } },
    { sheet: 'ROOMS', number: 2, cells: { ROOM_CODE: '101' } },
  ],
  readRows: [
    { sheet: 'FLOORS', number: 2, cells: { FLOOR_CODE: 'T1' } },
    { sheet: 'FLOORS', number: 3, cells: { FLOOR_CODE: 'T2' } },
    { sheet: 'ROOMS', number: 2, cells: { ROOM_CODE: '101' } },
    { sheet: 'ROOMS', number: 4, cells: { ROOM_CODE: '103', ROOM_ROOM_TYPE: 'NOPE' } },
  ],
  skipped: [],
};
const file = new File(['x'], 'du-lieu.xlsx');
const run = (actions: ImportAction[], from: ImportFlow = initialImportFlow) => actions.reduce(importFlowReducer, from);

describe('import flow', () => {
  it('starts on the choice with the template selected', () => {
    expect(initialImportFlow).toMatchObject({ stage: 'choose', source: 'TEMPLATE', file: null, report: null });
  });

  it('goes template, upload, preview, import and done when the person fills the template', () => {
    const flow = run([
      { type: 'next' },
      { type: 'next' },
      { type: 'file', file },
      { type: 'reading' },
      { type: 'previewed', report },
      { type: 'importing' },
      { type: 'imported', report: { ...report, applied: true } },
    ]);
    expect(flow.stage).toBe('done');
    expect(flow.result?.applied).toBe(true);
  });

  it('skips the template step for a file from another system', () => {
    const flow = run([{ type: 'source', source: 'EXTERNAL' }, { type: 'next' }]);
    expect(flow.stage).toBe('upload');
    expect(importFlowReducer(flow, { type: 'back' }).stage).toBe('choose');
  });

  it('keeps the chosen way and file when the person steps back', () => {
    const preview = run([
      { type: 'next' },
      { type: 'next' },
      { type: 'file', file },
      { type: 'reading' },
      { type: 'previewed', report },
    ]);
    const back = importFlowReducer(preview, { type: 'back' });
    expect(back).toMatchObject({ stage: 'upload', source: 'TEMPLATE', report: null });
    expect(back.file).toBe(file);
    expect(importFlowReducer(back, { type: 'back' }).stage).toBe('template');
  });

  it('returns to the upload when the file could not be read', () => {
    const flow = run([{ type: 'next' }, { type: 'next' }, { type: 'file', file }, { type: 'reading' }]);
    expect(importFlowReducer(flow, { type: 'readFailed' })).toMatchObject({ stage: 'upload', file });
  });

  it('stays on the preview after a failed or refused import, and tells a refusal apart', () => {
    const importing = run([
      { type: 'next' },
      { type: 'next' },
      { type: 'file', file },
      { type: 'reading' },
      { type: 'previewed', report },
      { type: 'importing' },
    ]);
    expect(importFlowReducer(importing, { type: 'importFailed' })).toMatchObject({ stage: 'preview', refused: false });
    const refused = importFlowReducer(importing, { type: 'refused', report: { ...report, error: 2 } });
    expect(refused).toMatchObject({ stage: 'preview', refused: true });
    expect(refused.report?.error).toBe(2);
    expect(importFlowReducer(refused, { type: 'back' })).toMatchObject({ stage: 'upload', refused: false });
  });

  it('ignores an event that does not belong to the screen it arrives on', () => {
    expect(importFlowReducer(initialImportFlow, { type: 'previewed', report })).toBe(initialImportFlow);
    expect(importFlowReducer(initialImportFlow, { type: 'imported', report })).toBe(initialImportFlow);
    expect(importFlowReducer(initialImportFlow, { type: 'file', file })).toBe(initialImportFlow);
    expect(
      importFlowReducer({ ...initialImportFlow, stage: 'upload' }, { type: 'source', source: 'EXTERNAL' }).source,
    ).toBe('TEMPLATE');
  });

  it('names four steps for either way, without a column-matching step', () => {
    for (const labels of Object.values(importStepLabels)) {
      expect(labels).toHaveLength(4);
      expect(labels.map((label) => label.key).join(' ')).not.toMatch(/Ghép cột/);
    }
    expect(importStepLabels.EXTERNAL[1]).toEqual({ key: 'Đọc file' });
  });

  it('numbers the step in progress for each way', () => {
    expect(importStep({ stage: 'template', source: 'TEMPLATE' })).toBe(1);
    expect(importStep({ stage: 'upload', source: 'TEMPLATE' })).toBe(2);
    expect(importStep({ stage: 'upload', source: 'EXTERNAL' })).toBe(1);
    expect(importStep({ stage: 'reading', source: 'EXTERNAL' })).toBe(2);
    expect(importStep({ stage: 'preview', source: 'EXTERNAL' })).toBe(3);
    expect(importStep({ stage: 'importing', source: 'TEMPLATE' })).toBe(4);
    expect(importStep({ stage: 'done', source: 'TEMPLATE' })).toBe(5);
  });

  it('imports every previewed row and waits only while the backend works', () => {
    expect(rowsToImport(report)).toBe(3);
    expect(isWaiting('reading')).toBe(true);
    expect(isWaiting('importing')).toBe(true);
    expect(isWaiting('preview')).toBe(false);
  });
});

describe('the file of what was read', () => {
  const clean: ImportReport = { ...report, error: 0, errors: [] };
  const offered = (flow: Partial<ImportFlow>) =>
    offersReadFile({ source: 'EXTERNAL', report, refused: false, ...flow });

  it('is offered for a file from another system that has a refused row', () => {
    expect(offered({})).toBe(true);
  });

  it('is offered when a whole sheet was left out for a missing column, even with no refused row', () => {
    const skipped = [{ name: 'Phòng', code: 'DATA_IMPORT_SHEET_COLUMNS_MISSING' }];
    expect(offered({ report: { ...clean, skipped } })).toBe(true);
  });

  it('is not offered when nothing needs completing, whatever else was skipped', () => {
    expect(offered({ report: clean })).toBe(false);
    const other = [
      { name: 'Mặt hàng', code: 'DATA_IMPORT_SHEET_NOT_ALLOWED' },
      { name: 'Ghi chú', code: 'DATA_IMPORT_SHEET_UNKNOWN' },
    ];
    expect(offered({ report: { ...clean, skipped: other } })).toBe(false);
  });

  it('is not offered for the StayFlow template, with no report, or after a refused import', () => {
    expect(offered({ source: 'TEMPLATE' })).toBe(false);
    expect(offered({ report: null })).toBe(false);
    expect(offered({ refused: true })).toBe(false);
  });
});
