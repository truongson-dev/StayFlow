import { einvoiceConfigSchema, type EinvoiceConfig } from '@repo/entities/configuration';
import type { ConnectionTest } from '@repo/entities/einvoice';

export interface MisaTemplateChoice {
  serial: string;
  template: string;
  name: string;
  /** The policy that new invoices would take with this pair; null when the pair cannot be used. */
  value: EinvoiceConfig | null;
  /** New invoices already take this pair. */
  current: boolean;
}

/**
 * The templates a connection test returned, as choices for `einvoice.config`. MISA issues an invoice only for an
 * exact serial (`InvSeries`) and template (`InvTemplateNo`) pair and an invoice needs both, so a template MISA
 * lists without one of them, or that the policy cannot hold, offers no choice. Only the pair changes; the rest of
 * the policy is kept as saved.
 */
export function misaTemplateChoices(
  templates: ConnectionTest['templates'],
  policy: EinvoiceConfig,
): MisaTemplateChoice[] {
  return templates.map(({ serial, template, name }) => {
    const next = einvoiceConfigSchema.safeParse({ ...policy, serial, template });
    return {
      serial,
      template,
      name,
      value: serial && template && next.success ? next.data : null,
      current: !!serial && serial === policy.serial && template === policy.template,
    };
  });
}
