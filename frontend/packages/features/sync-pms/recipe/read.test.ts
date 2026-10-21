import { describe, expect, it } from 'vitest';
import type { AriaNode, BrowserObservation } from '@repo/shared/platform';
import { readDetail, readForm, readTable, tableColumns, tableRows } from './read';

const page = (...tree: AriaNode[]): BrowserObservation => ({
  frames: [{ frameId: 0, url: 'https://pms.example/p/rooms', documentId: 'doc', revision: 1, tree, candidates: [] }],
});
const cell = (name?: string): AriaNode => ({ role: 'gridcell', ...(name === undefined ? {} : { name }) });
const header = (name?: string): AriaNode => ({ role: 'columnheader', ...(name === undefined ? {} : { name }) });
const grid = (headers: Array<string | undefined>, ...records: Array<Array<string | undefined>>): AriaNode => ({
  role: 'grid',
  name: 'Data table',
  children: [
    { role: 'rowgroup', children: [{ role: 'row', children: headers.map(header) }] },
    {
      role: 'rowgroup',
      children: records.map((values) => ({
        role: 'row',
        name: values.join(' '),
        children: ['', ...values.map(cell)],
      })),
    },
  ],
});

describe('recipe reading', () => {
  it('reads each record field from the cell under its column header', () => {
    const rooms = page(
      { role: 'heading', name: 'Phòng' },
      grid(
        [undefined, 'Tên phòng ', 'Tên hạng phòng ', 'Khu vực ', 'Giá giờ'],
        [undefined, 'EXE804', 'Executive', 'Tầng 8', '300,000'],
        [undefined, 'DLX601', 'Deluxe', 'Tầng 6-7', '220,000'],
      ),
    );
    expect(readTable(rooms, { columns: { name: 'Tên phòng', type: 'Tên hạng phòng', floor: 'Khu vực' } })).toEqual([
      { name: 'EXE804', type: 'Executive', floor: 'Tầng 8' },
      { name: 'DLX601', type: 'Deluxe', floor: 'Tầng 6-7' },
    ]);
  });
  it('compares headers as a reader does: composed accents, case and spacing aside', () => {
    const decomposed = 'Tên hạng phòng'.normalize('NFD');
    const types = page(grid([decomposed, 'SL  phòng'], ['Standard', '4']));
    expect(readTable(types, { columns: { name: 'tên hạng phòng', rooms: 'SL phòng' } })).toEqual([
      { name: 'Standard', rooms: '4' },
    ]);
  });
  it('skips a table that lacks a named column and finds none when no table holds them all', () => {
    const two = page(grid(['Mã'], ['A1']), grid(['Mã', 'Tên phòng'], ['A2', 'P201']));
    expect(readTable(two, { columns: { name: 'Tên phòng' } })).toEqual([{ name: 'P201' }]);
    expect(readTable(two, { columns: { name: 'Tên phòng', floor: 'Khu vực' } })).toBeNull();
  });
  it('reads a cell that shows its words through its content', () => {
    const nested = page({
      role: 'table',
      children: [
        { role: 'row', children: [header('Tên phòng')] },
        { role: 'row', children: [{ role: 'cell', children: [{ role: 'link', name: 'P101' }] }] },
      ],
    });
    expect(readTable(nested, { columns: { name: 'Tên phòng' } })).toEqual([{ name: 'P101' }]);
  });
  it('reads a form value from the input beside its label', () => {
    const field = (label: string, value: string): AriaNode => ({
      role: 'generic',
      children: [
        { role: 'generic', text: label },
        { role: 'generic', children: [{ role: 'generic', children: [{ role: 'textbox', text: value }] }] },
      ],
    });
    const info = page({
      role: 'generic',
      children: [field('Tiền tệ', 'VND'), field('Địa chỉ', 'Tỉnh Nghệ An'), { role: 'textbox', value: '12' }],
    });
    expect(readForm(info, { fields: { currency: 'Tiền tệ', address: 'Địa chỉ', email: 'Email' } })).toEqual({
      currency: 'VND',
      address: 'Tỉnh Nghệ An',
    });
  });
  it("keeps a record's detail opened in its table out of its records and reads its numbers by label", () => {
    // KiotViet (live probe, 2026-11-03): the detail is a row after its record's, one wide cell holding its own tabs,
    // labelled values and a price table.
    const detail: AriaNode = {
      role: 'row',
      children: [
        {
          role: 'gridcell',
          children: [
            { role: 'tablist', children: [{ role: 'tab', name: 'Tổng quan' }] },
            {
              role: 'generic',
              children: [
                { role: 'generic', text: 'Sức chứa tối đa' },
                { role: 'generic', children: [{ role: 'textbox', name: 'Chưa có', text: '3 người lớn, 2 trẻ em' }] },
              ],
            },
            grid(['Loại hình lưu trú', 'Giá cơ sở'], ['Ngày đêm', '500,000']),
          ],
        },
      ],
    };
    const types = page({
      role: 'grid',
      children: [
        { role: 'row', children: [header('Mã'), header('Tên hạng phòng')] },
        { role: 'row', ref: 'e1', children: [cell('STD'), cell('Standard')] },
        detail,
        { role: 'row', ref: 'e2', children: [cell('DLX'), cell('Deluxe')] },
      ],
    });
    const spec = { columns: { code: 'Mã', name: 'Tên hạng phòng' } };
    expect(readTable(types, spec)).toEqual([
      { code: 'STD', name: 'Standard' },
      { code: 'DLX', name: 'Deluxe' },
    ]);
    expect(tableColumns(types)).toEqual([
      { header: 'Mã', samples: ['STD', 'DLX'] },
      { header: 'Tên hạng phòng', samples: ['Standard', 'Deluxe'] },
    ]);
    const [standard, deluxe] = tableRows(types, spec)!;
    expect([standard!.ref, standard!.detail, deluxe!.ref, deluxe!.detail]).toEqual(['e1', detail, 'e2', undefined]);
    // An input's placeholder is not its value; a number the value does not have is absent.
    const fields = { maxAdult: { label: 'Sức chứa tối đa', at: 1 }, maxChildren: { label: 'Sức chứa tối đa', at: 2 } };
    expect(readDetail(standard!.detail!, { fields })).toEqual({ maxAdult: '3', maxChildren: '2' });
    expect(
      readDetail(standard!.detail!, { fields: { ...fields, extra: { label: 'Sức chứa tối đa', at: 3 } } }),
    ).toEqual({ maxAdult: '3', maxChildren: '2' });
    expect(readForm(page(detail), { fields: { max: 'Sức chứa tối đa' } })).toEqual({ max: '3 người lớn, 2 trẻ em' });
    // A PMS that shows no children's number ("3 người lớn") takes none; an adult count it does not show is absent.
    const adults: Exclude<AriaNode, string> = JSON.parse(
      JSON.stringify(detail).replace('3 người lớn, 2 trẻ em', '3 người lớn'),
    );
    expect(readDetail(adults, { fields, zero: ['maxChildren'] })).toEqual({ maxAdult: '3', maxChildren: '0' });
    expect(
      readDetail(adults, { fields: { maxChildren: fields.maxChildren }, zero: ['maxChildren', 'standardChildren'] }),
    ).toEqual({ maxChildren: '0', standardChildren: '0' });
    const none: Exclude<AriaNode, string> = JSON.parse(
      JSON.stringify(detail).replace('3 người lớn, 2 trẻ em', 'Chưa nhập'),
    );
    expect(readDetail(none, { fields, zero: ['maxChildren'] })).toEqual({ maxChildren: '0' });
  });
});
