import { layoutClasses } from '@/shared/landing-styles';
import styles from './contact.module.css';
import { Input, MultilineInput, Label, Text } from '@di/ui';
import { useI18n } from '@/shared/landing-i18n';
import { PlainButton, TrialRequestCaptcha, TrialRequestNotice, TrialRequestSuccess } from '@/shared/landing-ui';
import { useTheme } from '@/shared/landing-preferences';
import { trialRequestFormMessage, useTrialRequestForm, type TrialRequestField } from './lib/use-trial-request-form';
import { Icon } from '@di/ui/marketing.web';
import { ContactScene } from './contact-scene';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

const FULL_WIDTH = new Set(['email', 'need', 'note']);

/** `captchaSiteKey` is resolved from the runtime env by the app layer. */
export default function ContactForm({ captchaSiteKey }: { captchaSiteKey: string }) {
  const { t, lang } = useI18n();
  const { theme } = useTheme();

  const { state, onSubmit, invalid, reset, captcha } = useTrialRequestForm();
  const message = trialRequestFormMessage(state, t.form);

  return (
    <ContactScene>
      <div className={marketingClasses('container-page')}>
        <div className={styles.layout}>
          {/* left copy */}
          <div className={styles.copy}>
            <Text render="h2" display="block" className={styles.title}>
              {t.form.title}
            </Text>
            <Text render="p" display="block" className={styles.description}>
              {t.form.desc}
            </Text>

            <ul className={styles.benefits}>
              {t.hero.badges.slice(0, 4).map((b) => (
                <li key={b} className={styles.benefit}>
                  <span className={styles.check}>
                    <Icon name="check" className={marketingClasses('h-3 w-3')} />
                  </span>
                  {b}
                </li>
              ))}
            </ul>
          </div>

          {/* right form / success */}
          <div className={styles.formCard}>
            <Text render="h3" className={styles.formTitle}>
              {t.form.panelTitle}
            </Text>
            <Text render="p" className={styles.formIntro}>
              {t.form.panelDesc}
            </Text>
            {message && <TrialRequestNotice tone={message.tone} text={message.text} />}
            {state.kind === 'success' ? (
              <TrialRequestSuccess
                title={t.form.successTitle}
                text={t.form.success}
                again={t.form.again}
                onAgain={reset}
              />
            ) : (
              <form noValidate onSubmit={(e) => void onSubmit(e)} className={styles.form}>
                {t.form.fields.map((field) => (
                  <div
                    key={field.name}
                    className={`${styles.field} ${FULL_WIDTH.has(field.name) ? styles.fullWidth : ''}`}
                  >
                    {field.type === 'textarea' ? (
                      <MultilineInput
                        id={field.name}
                        name={field.name}
                        aria-required={!field.optional}
                        aria-invalid={invalid.includes(field.name as TrialRequestField)}
                        borderColor={
                          invalid.includes(field.name as TrialRequestField) ? '$operationsDangerTextThemed' : undefined
                        }
                        rows={3}
                        width="100%"
                        // Chỉ cho kéo giãn theo chiều dọc, có giới hạn: kéo ngang sẽ làm tràn khung form.
                        maxHeight={240}
                        style={{ resize: 'vertical' }}
                        placeholder=" "
                        className={styles.control}
                      />
                    ) : (
                      <Input
                        id={field.name}
                        name={field.name}
                        aria-required={!field.optional}
                        aria-invalid={invalid.includes(field.name as TrialRequestField)}
                        borderColor={
                          invalid.includes(field.name as TrialRequestField) ? '$operationsDangerTextThemed' : undefined
                        }
                        type={field.type === 'email' ? 'email' : field.type === 'tel' ? 'tel' : 'text'}
                        width="100%"
                        placeholder=" "
                        className={styles.control}
                      />
                    )}
                    <Label htmlFor={field.name} className={styles.label}>
                      {field.label}
                      {!field.optional && <span aria-hidden="true"> *</span>}
                    </Label>
                  </div>
                ))}
                <div style={{ gridColumn: '1 / -1' }}>
                  <TrialRequestCaptcha
                    siteKey={captchaSiteKey}
                    lang={lang}
                    theme={theme}
                    round={captcha.round}
                    onToken={captcha.onToken}
                    onUnavailable={captcha.onUnavailable}
                  />
                </div>
                <PlainButton
                  className={styles.submit}
                  tone="primary"
                  disabled={state.kind === 'submitting'}
                  type="submit"
                >
                  {state.kind === 'submitting' ? (
                    t.form.submitting
                  ) : (
                    <>
                      {t.form.cta}
                      <svg
                        viewBox="0 0 24 24"
                        className={marketingClasses('h-4 w-4')}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </>
                  )}
                </PlainButton>
              </form>
            )}
          </div>
        </div>
      </div>
    </ContactScene>
  );
}
