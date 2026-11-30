import { expect, it } from 'vitest';
import type { EinvoiceConfig } from '@repo/entities/configuration';
import { misaTemplateChoices } from './misa-templates';

const policy: EinvoiceConfig = {
  issueMode: 'PROVIDER_API',
  provider: 'MISA',
  providerMode: 'SANDBOX',
  sellerName: 'Hotel',
  sellerTaxCode: '0101234567',
  sellerAddress: '',
  sellerPhone: '',
  sellerEmail: '',
  sellerBankAccount: '',
  sellerBankName: '',
  serial: '1C26TAA',
  template: '1',
};

it('offers a MISA pair as the policy with only the serial and template changed', () => {
  const [choice] = misaTemplateChoices([{ serial: '1C26TBB', template: '2', name: 'GTGT' }], policy);
  expect(choice).toMatchObject({ serial: '1C26TBB', template: '2', current: false });
  expect(choice?.value).toEqual({ ...policy, serial: '1C26TBB', template: '2' });
});

it('marks the pair new invoices already take', () => {
  const choices = misaTemplateChoices(
    [
      { serial: '1C26TAA', template: '1', name: 'GTGT' },
      { serial: '1C26TAA', template: '2', name: 'GTGT' },
    ],
    policy,
  );
  expect(choices.map((choice) => choice.current)).toEqual([true, false]);
});

it('offers no choice for a template missing its serial or number, or longer than the policy holds', () => {
  const choices = misaTemplateChoices(
    [
      { serial: '', template: '1', name: 'No serial' },
      { serial: '1C26TAA', template: '', name: 'No template' },
      { serial: '1C26TAA'.repeat(3), template: '1', name: 'Too long' },
    ],
    { ...policy, serial: '', template: '' },
  );
  expect(choices.map((choice) => choice.value)).toEqual([null, null, null]);
  expect(choices.map((choice) => choice.current)).toEqual([false, false, false]);
});
