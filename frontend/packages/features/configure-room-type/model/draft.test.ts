import { describe, expect, it } from 'vitest';
import { roomTypeDraft, roomTypeInput, setStandardCapacity } from './draft';

describe('room type draft', () => {
  it('starts a new room type at two adults and no children, and an existing one at its saved values', () => {
    expect(roomTypeDraft(null)).toEqual({
      code: '',
      name: '',
      standardAdult: '2',
      standardChildren: '0',
      maxAdult: '2',
      maxChildren: '0',
    });
    expect(
      roomTypeDraft({ code: 'STE', name: 'Suite', standardAdult: 2, standardChildren: 1, maxAdult: 3, maxChildren: 2 }),
    ).toMatchObject({ standardAdult: '2', standardChildren: '1', maxAdult: '3', maxChildren: '2' });
  });

  it('lifts a maximum together with a raised standard capacity, never lowers it', () => {
    const start = roomTypeDraft(null);
    const raised = setStandardCapacity(start, 'standardAdult', '4');
    expect(raised).toMatchObject({ standardAdult: '4', maxAdult: '4' });
    expect(setStandardCapacity(raised, 'standardAdult', '3')).toMatchObject({ standardAdult: '3', maxAdult: '4' });
    expect(setStandardCapacity(start, 'standardChildren', '1')).toMatchObject({
      standardChildren: '1',
      maxChildren: '1',
      maxAdult: '2',
    });
  });

  it('leaves the maximum alone while the typed text is not a count', () => {
    const start = roomTypeDraft(null);
    expect(setStandardCapacity(start, 'standardAdult', '')).toMatchObject({ standardAdult: '', maxAdult: '2' });
    expect(setStandardCapacity(start, 'standardAdult', '1.5')).toMatchObject({ standardAdult: '1.5', maxAdult: '2' });
    expect(setStandardCapacity({ ...start, maxAdult: 'x' }, 'standardAdult', '3')).toMatchObject({ maxAdult: 'x' });
  });

  it('saves trimmed text and whole numbers', () => {
    expect(
      roomTypeInput({
        code: ' DLX ',
        name: ' Deluxe ',
        standardAdult: ' 2',
        standardChildren: '0',
        maxAdult: '3',
        maxChildren: '1 ',
      }),
    ).toEqual({ code: 'DLX', name: 'Deluxe', standardAdult: 2, standardChildren: 0, maxAdult: 3, maxChildren: 1 });
  });
});
