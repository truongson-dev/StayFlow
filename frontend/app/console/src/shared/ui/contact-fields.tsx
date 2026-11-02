import { FormField, FormGrid, FormSection } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';

interface ContactDraft {
  contactName: string;
  contactPhone: string;
  contactEmail: string;
}

/** The optional contact group of a debtor or creditor. Fields are named so a form's errors land on them. */
export function ContactFields<Contact extends ContactDraft>({
  value,
  disabled,
  onChange,
}: {
  value: Contact;
  disabled: boolean;
  onChange: (value: Contact) => void;
}) {
  const { t } = useConsoleText();
  return (
    <FormSection title={t('Thông tin liên lạc')} description={t('Không bắt buộc. Lưu để biết gọi cho ai khi đến hạn.')}>
      <FormField
        appearance="comfortable"
        disabled={disabled}
        label={t('Người liên hệ')}
        name="contactName"
        value={value.contactName}
        onChange={(contactName) => onChange({ ...value, contactName })}
      />
      <FormGrid columns={2} minColumnWidth={160} gap={16} rowGap={18} responsive>
        <FormField
          appearance="comfortable"
          disabled={disabled}
          label={t('Số điện thoại')}
          name="contactPhone"
          type="tel"
          value={value.contactPhone}
          onChange={(contactPhone) => onChange({ ...value, contactPhone })}
        />
        <FormField
          appearance="comfortable"
          disabled={disabled}
          label={t('Email')}
          name="contactEmail"
          type="email"
          value={value.contactEmail}
          onChange={(contactEmail) => onChange({ ...value, contactEmail })}
        />
      </FormGrid>
    </FormSection>
  );
}
