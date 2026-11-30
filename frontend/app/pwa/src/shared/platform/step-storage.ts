import { createTabStorage } from './tab-storage';

/**
 * The journal of the BPMN steps this tab reports: case ids, sequence numbers and the moments waiting to be resent.
 * No guest data and no credential; scoped to this tab, whose cases are its own.
 */
export const guestStepStorage = createTabStorage('Process step');
