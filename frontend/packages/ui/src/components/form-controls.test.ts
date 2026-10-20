import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DateField,
  DateRangeField,
  Field,
  FieldLabel,
  FormField,
  FormGrid,
  FormSection,
  Input,
  TimeInput,
  UIProvider,
} from '../index';
import { formGridColumnBasis } from './desktop-patterns';

const render = (element: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(UIProvider, null, element));
const attribute = (markup: string, tag: string, name: string) =>
  new RegExp(`<${tag}[^>]*\\s${name}="([^"]*)"`).exec(markup)?.[1];

describe('form controls', () => {
  it('labels a control with one style and a required mark', () => {
    const markup = render(createElement(FieldLabel, { htmlFor: 'name', required: true, children: 'Họ tên' }));
    expect(markup).toContain('for="name"');
    expect(markup).toContain('Họ tên');
    // The mark is visual; the accessible name stays the label text alone.
    expect(markup).toMatch(/aria-hidden="true"[^>]*>( |&nbsp;)?\*/);
    // Global style selectors are not visible required marks.
    const optional = render(createElement(FieldLabel, { children: 'Ghi chú' })).replace(
      /<style\b[^>]*>[\s\S]*?<\/style>/g,
      '',
    );
    expect(optional).not.toContain(' *');
  });

  it('keeps the action of a field on its label line, outside the label', () => {
    const markup = render(
      createElement(Field, {
        label: 'Bên trả',
        required: true,
        labelAction: createElement('button', { type: 'button' }, 'Tạo bên mới'),
        children: ({ id }: { id: string }) => createElement(Input, { id }),
      }),
    );
    expect(markup).toContain('>Tạo bên mới</button>');
    expect(/<label\b[\s\S]*?<\/label>/.exec(markup)?.[0]).not.toContain('Tạo bên mới');
  });

  it('binds the visible label and the hint to the control it renders', () => {
    const markup = render(
      createElement(Field, {
        label: 'Số điện thoại',
        hint: 'Không bắt buộc',
        children: ({ id, describedBy }: { id: string; describedBy?: string }) =>
          createElement(Input, { id, 'aria-describedby': describedBy }),
      }),
    );
    const id = attribute(markup, 'input', 'id');
    expect(id).toBeTruthy();
    expect(attribute(markup, 'label', 'for')).toBe(id);
    expect(attribute(markup, 'input', 'aria-describedby')).toBe(`${id}-hint`);
    expect(markup).toContain(`id="${id}-hint"`);
  });

  it('keeps invalid guest names visible and announces the correction next to the field', () => {
    const markup = render(
      createElement(Field, {
        label: 'Họ tên',
        hint: 'Theo giấy tờ',
        error: 'Không chứa chữ số',
        children: ({ id, describedBy, invalid }: { id: string; describedBy?: string; invalid: boolean }) =>
          createElement(Input, { id, 'aria-describedby': describedBy, 'aria-invalid': invalid }),
      }),
    );
    const id = attribute(markup, 'input', 'id');
    expect(attribute(markup, 'input', 'aria-invalid')).toBe('true');
    expect(attribute(markup, 'input', 'aria-describedby')).toBe(`${id}-hint ${id}-error`);
    // Every described-by token must resolve to its own element, never a space-joined id.
    expect(markup).toContain(`id="${id}-hint"`);
    expect(markup).toContain(`id="${id}-error"`);
    expect(markup).not.toContain(`id="${id}-hint ${id}-error"`);
    expect(markup).toContain('Không chứa chữ số');
    // Linked text, not a per-field alert: the form summary makes the one announcement.
    expect(markup).not.toContain('role="alert"');
  });

  it('names a section group by its heading', () => {
    const markup = render(createElement(FormSection, { title: 'Người đặt', children: 'fields' }));
    const heading = /<[^>]*role="heading"[^>]*id="([^"]+)"|<[^>]*id="([^"]+)"[^>]*role="heading"/.exec(markup);
    const id = heading?.[1] ?? heading?.[2];
    expect(id).toBeTruthy();
    expect(markup).toContain(`aria-labelledby="${id}"`);
    expect(markup).toContain('aria-level="3"');
  });

  it('shows a date field as a labelled dd/MM/yyyy trigger', () => {
    const markup = render(
      createElement(DateField, {
        label: 'Ngày nhận phòng',
        required: true,
        value: '2026-10-04',
        onValueChange: () => undefined,
        locale: 'vi-VN',
      }),
    );
    const id = attribute(markup, 'button', 'id');
    expect(id).toBeTruthy();
    expect(attribute(markup, 'label', 'for')).toBe(id);
    expect(markup).toContain('04/10/2026');
    expect(markup).toContain(' *');
    // The visible label names the trigger; the chosen date stays announced as its description.
    expect(attribute(markup, 'button', 'aria-describedby')).toBe(`${id}-value`);
    expect(markup).toMatch(new RegExp(`id="${id}-value"[^>]*>04/10/2026<`));
    const range = render(
      createElement(DateRangeField, {
        label: 'Khoảng ngày',
        value: { start: '2026-10-04', end: '2026-10-06' },
        onValueChange: () => undefined,
        locale: 'en-GB',
      }),
    );
    expect(attribute(range, 'label', 'for')).toBe(attribute(range, 'button', 'id'));
    expect(range).toContain('04/10/2026');
    expect(range).toContain('06/10/2026');
  });

  it('shows a time as 24-hour text with a numeric keyboard', () => {
    const markup = render(createElement(TimeInput, { id: 'start', value: '20:15', onValueChange: () => undefined }));
    expect(attribute(markup, 'input', 'value')).toBe('20:15');
    expect(markup).toMatch(/inputmode="numeric"/i);
    expect(attribute(markup, 'input', 'placeholder')).toBe('HH:mm');
    expect(markup).not.toContain('type="time"');
  });

  it('caps grid rows at three equal columns and wraps the rest', () => {
    expect(formGridColumnBasis(1, 32)).toBe('100%');
    expect(formGridColumnBasis(2, 32)).toBe('calc((100% - 32px) / 2)');
    expect(formGridColumnBasis(3, 24)).toBe('calc((100% - 48px) / 3)');
    const fields = (count: number) =>
      Array.from({ length: count }, (_, index) =>
        createElement(FormField, { key: index, label: `Field ${index}`, appearance: 'plain' }),
      );
    // Atomic CSS: every field of one grid shares one flex-basis class; its rule holds the column calc.
    const basisClasses = (markup: string) =>
      markup.slice(markup.lastIndexOf('</style>')).match(/_fb-calc[^\s"]+/g) ?? [];
    const ten = render(createElement(FormGrid, { responsive: true, children: fields(10) }));
    expect(ten).toContain('calc((100% - 64px) / 3)');
    expect(ten).toContain('flex-wrap:wrap');
    expect(basisClasses(ten)).toHaveLength(10);
    expect(new Set(basisClasses(ten)).size).toBe(1);
    const two = render(createElement(FormGrid, { children: fields(2) }));
    expect(two).toContain('calc((100% - 32px) / 2)');
    expect(basisClasses(two)).toHaveLength(2);
    expect(basisClasses(two)[0]).not.toBe(basisClasses(ten)[0]);
    // Stacked settings panels keep three tracks, so one or two fields line up with a ten-field panel.
    const lone = render(createElement(FormGrid, { fixedColumns: true, children: fields(1) }));
    expect(lone).toContain('calc((100% - 64px) / 3)');
    expect(basisClasses(lone)).toHaveLength(1);
    // Without it a lone field takes the whole row.
    expect(basisClasses(render(createElement(FormGrid, { children: fields(1) })))).toHaveLength(0);
  });
});
