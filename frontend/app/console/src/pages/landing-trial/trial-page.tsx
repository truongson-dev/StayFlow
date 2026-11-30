import { layoutClasses } from '@/shared/landing-styles';
import styles from './trial.module.css';
import { Input, MultilineInput, Label, Text } from '@di/ui';
import { useI18n } from '@/shared/landing-i18n';
import { PlainButton, TrialRequestCaptcha, TrialRequestNotice, TrialRequestSuccess } from '@/shared/landing-ui';
import { useTheme } from '@/shared/landing-preferences';
import { trialRequestFormMessage, useTrialRequestForm, type TrialRequestField } from '@/widgets/landing-contact';
import { useReveal } from '@/shared/landing-platform';
import { Icon } from '@di/ui/marketing.web';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

const FULL_WIDTH = new Set(['hotel', 'need', 'note']);

// Dedicated trial-signup page — a real route (not an in-page anchor), so
// "Dùng thử miễn phí" opens its own page instead of scrolling the homepage.
/** `captchaSiteKey` is resolved from the build env by the app layer. */
export default function TrialPage({ captchaSiteKey }: { captchaSiteKey: string }) {
  const { t, lang } = useI18n();
  const { theme } = useTheme();
  useReveal();

  const { state, onSubmit, invalid, reset, captcha } = useTrialRequestForm();
  const message = trialRequestFormMessage(state, t.form);

  return (
    <div>
      <main className={marketingClasses('pt-28 pb-20 sm:pt-32 md:pt-36 md:pb-28')}>
        <div
          className={marketingClasses('container-page grid grid-cols-fluid gap-10 lg:grid-cols-[1fr_0.85fr] lg:gap-14')}
        >
          {/* left: signup form */}
          <div
            className={marketingClasses(
              'reveal rounded-[2rem] border border-line bg-card p-6 shadow-strong sm:p-8 lg:p-10',
            )}
          >
            <Text
              render="h1"
              display="block"
              className={marketingClasses('text-2xl font-bold leading-tight text-ink sm:text-3xl md:text-[2.1rem]')}
            >
              {t.form.title}
            </Text>
            <Text render="p" display="block" className={marketingClasses('mt-3 text-[15px] leading-relaxed text-sub')}>
              {t.form.desc}
            </Text>

            <div className={marketingClasses('my-7 h-px w-full bg-line')} />

            {message && <TrialRequestNotice tone={message.tone} text={message.text} />}
            {state.kind === 'success' ? (
              <TrialRequestSuccess
                title={t.form.successTitle}
                text={t.form.success}
                again={t.form.again}
                onAgain={reset}
              />
            ) : (
              <form
                noValidate
                onSubmit={(e) => void onSubmit(e)}
                className={marketingClasses('grid grid-cols-fluid gap-4 sm:grid-cols-2')}
              >
                {t.form.fields.map((field) => (
                  <div key={field.name} className={marketingClasses(FULL_WIDTH.has(field.name) ? 'sm:col-span-2' : '')}>
                    <Label
                      htmlFor={field.name}
                      className={marketingClasses('mb-1.5 block text-xs font-semibold text-sub')}
                    >
                      {field.label}
                      {!field.optional && <span aria-hidden="true"> *</span>}
                    </Label>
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
                        placeholder={field.label}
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
                        placeholder={field.label}
                      />
                    )}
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
                <PlainButton tone="primary" disabled={state.kind === 'submitting'} type="submit">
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

          {/* right: what you get, no fabricated logos — just real product value */}
          <div className={marketingClasses('reveal')}>
            <Text
              render="p"
              className={marketingClasses(
                'mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand',
              )}
            >
              <span className={marketingClasses('block h-1.5 w-1.5 shrink-0 rounded-full bg-brand')} />
              {t.hero.eyebrow}
            </Text>
            <Text
              render="h2"
              display="block"
              className={marketingClasses('text-xl font-bold leading-tight text-ink sm:text-2xl')}
            >
              {t.benefits.title}
            </Text>

            <ul className={marketingClasses('mt-6 space-y-3.5')}>
              {t.benefits.cards.slice(0, 5).map((card) => (
                <li
                  key={card.title}
                  className={marketingClasses(
                    'flex items-start gap-3 rounded-2xl border border-line bg-card p-4 shadow-soft',
                  )}
                >
                  <span
                    className={marketingClasses(
                      'mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-brand',
                    )}
                  >
                    <Icon name="check" className={marketingClasses('h-3.5 w-3.5')} />
                  </span>
                  <div>
                    <Text render="p" display="block" className={marketingClasses('text-sm font-bold text-ink')}>
                      {card.title}
                    </Text>
                    <Text
                      render="p"
                      display="block"
                      className={marketingClasses('mt-0.5 text-[13px] leading-relaxed text-sub')}
                    >
                      {card.desc}
                    </Text>
                  </div>
                </li>
              ))}
            </ul>

            <div className={marketingClasses('mt-6 flex flex-wrap gap-2')}>
              {t.social.partners.map((p) => (
                <span
                  key={p}
                  className={marketingClasses(
                    'rounded-full border border-line bg-card/70 px-3 py-1.5 text-xs font-medium text-sub shadow-sm',
                  )}
                >
                  {p}
                </span>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
