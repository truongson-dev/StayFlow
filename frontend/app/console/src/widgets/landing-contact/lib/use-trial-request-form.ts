import { createContext, useContext, useEffect, useRef, useState, type FormEvent } from 'react';

/** API field names of the free-trial registration. */
export type TrialRequestDraftField = 'fullName' | 'phone' | 'email' | 'need' | 'note';
/** Untrimmed values as typed; the port trims and validates them. */
export type TrialRequestDraft = Record<TrialRequestDraftField, string>;
export type TrialRequestFailure = 'request' | 'captcha' | 'unavailable' | 'duplicate';

/**
 * Free-trial workflow from `@repo/features/submit-trial-request` (validation limits, endpoint, error
 * classification). Shared cannot import features, so App wires the implementation through this context.
 */
export interface TrialRequestPort {
  /** Rejected fields in form order; empty when the draft can be sent. */
  invalidFields(draft: TrialRequestDraft): readonly TrialRequestDraftField[];
  submit(draft: TrialRequestDraft, captchaToken: string, signal: AbortSignal): Promise<unknown>;
  /** Which message a rejected submission shows. */
  failure(error: unknown): TrialRequestFailure;
}
export const TrialRequestContext = createContext<TrialRequestPort | null>(null);

/** Website field names, as rendered by the contact and trial forms. */
export type TrialRequestField = 'fullname' | 'phone' | 'email' | 'need' | 'note';

const FIELD_NAMES: Record<TrialRequestDraftField, TrialRequestField> = {
  fullName: 'fullname',
  phone: 'phone',
  email: 'email',
  need: 'need',
  note: 'note',
};

const text = (data: FormData, name: TrialRequestField) => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};

/** Reads the shared contact/trial markup by field name into the API field names. */
export function trialRequestDraft(data: FormData): TrialRequestDraft {
  return {
    fullName: text(data, 'fullname'),
    phone: text(data, 'phone'),
    email: text(data, 'email'),
    need: text(data, 'need'),
    note: text(data, 'note'),
  };
}

/** Rejected fields under their website names, so the form can highlight them. */
export function invalidTrialRequestFields(port: TrialRequestPort, draft: TrialRequestDraft): TrialRequestField[] {
  return port.invalidFields(draft).map((field) => FIELD_NAMES[field]);
}

export type TrialRequestFormState =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'success' }
  | { kind: 'error'; reason: 'validation'; fields: TrialRequestField[] }
  | { kind: 'error'; reason: TrialRequestFailure };

export interface TrialRequestFormCopy {
  submitting: string;
  successTitle: string;
  error: string;
  validation: string;
  /** Checkbox not ticked, expired or rejected by the backend. */
  captcha: string;
  /** Captcha could not load or the backend could not verify it; offers another contact channel. */
  unavailable: string;
  /** The email or phone already has a registration in progress; points to the mailbox, never to its code. */
  duplicate: string;
}

/**
 * Translated toast for the current state. Fixable input (fields, captcha) is a warning; a request that could not be
 * sent or verified is an error; a registration already in progress is information.
 */
export function trialRequestFormMessage(
  state: TrialRequestFormState,
  copy: TrialRequestFormCopy,
): { tone: 'info' | 'success' | 'warning' | 'error'; text: string } | null {
  switch (state.kind) {
    case 'idle':
      return null;
    case 'submitting':
      return { tone: 'info', text: copy.submitting };
    case 'success':
      return { tone: 'success', text: copy.successTitle };
    case 'error': {
      if (state.reason === 'duplicate') return { tone: 'info', text: copy.duplicate };
      const failed = state.reason === 'request' || state.reason === 'unavailable';
      return { tone: failed ? 'error' : 'warning', text: state.reason === 'request' ? copy.error : copy[state.reason] };
    }
  }
}

/**
 * One submission at a time; the form clears itself on success and keeps the typed values on failure.
 * `invalid` names the fields to highlight after a rejected submit and empties on the next attempt.
 * `captcha` wires the checkbox: a token is required to send, and `round` changes after every request
 * because Google accepts each token once.
 */
export function useTrialRequestForm() {
  const port = useContext(TrialRequestContext);
  if (!port) throw new Error('Missing trial request workflow');
  const [state, setState] = useState<TrialRequestFormState>({ kind: 'idle' });
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state.kind === 'submitting') return;
    const form = event.currentTarget;
    const draft = trialRequestDraft(new FormData(form));
    const fields = invalidTrialRequestFields(port, draft);
    if (fields.length > 0) {
      setState({ kind: 'error', reason: 'validation', fields });
      return;
    }
    if (!captchaToken) {
      setState({ kind: 'error', reason: 'captcha' });
      return;
    }
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setState({ kind: 'submitting' });
    try {
      await port.submit(draft, captchaToken, current.signal);
      if (current.signal.aborted) return;
      form.reset();
      setState({ kind: 'success' });
    } catch (error) {
      if (!current.signal.aborted) setState({ kind: 'error', reason: port.failure(error) });
    } finally {
      if (!current.signal.aborted) {
        setCaptchaToken(null);
        setRound((value) => value + 1);
      }
    }
  };

  const invalid = state.kind === 'error' && state.reason === 'validation' ? state.fields : [];
  const reset = () => setState({ kind: 'idle' });
  const captcha = {
    round,
    onToken: setCaptchaToken,
    onUnavailable: () => setState({ kind: 'error', reason: 'unavailable' }),
  };
  return { state, onSubmit, invalid, reset, captcha };
}
