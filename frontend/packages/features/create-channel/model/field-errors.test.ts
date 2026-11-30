import { describe, expect, it } from 'vitest';
import { channelFieldErrors } from './field-errors';

describe('channelFieldErrors', () => {
  it('asks for a name and caps the description', () => {
    expect(channelFieldErrors({ name: '', description: 'x'.repeat(2001), sortOrder: 0 })).toEqual({
      name: { key: 'Nhập tên kênh.' },
      description: { key: 'Mô tả tối đa 2000 ký tự.' },
    });
  });

  it('caps the name', () => {
    expect(channelFieldErrors({ name: 'x'.repeat(201), description: null }).name).toEqual({
      key: 'Tên kênh tối đa 200 ký tự.',
    });
  });

  it('accepts a named channel', () => {
    expect(channelFieldErrors({ name: 'Lễ tân', description: null, sortOrder: 1 })).toEqual({});
  });
});
