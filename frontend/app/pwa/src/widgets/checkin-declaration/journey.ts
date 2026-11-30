/** Stable decisions, with one trip question per screen and no final review detour; a group answers how it pays last. */
export type Screen =
  | 'welcome'
  | 'dates'
  | 'purpose'
  | 'room'
  | 'channel'
  | 'method'
  | 'scan'
  | 'identity'
  | 'contact'
  | 'companions'
  | 'group'
  | 'payment';
export const progress: Record<Screen, number> = {
  welcome: 0,
  dates: 1,
  purpose: 2,
  room: 3,
  channel: 4,
  method: 5,
  scan: 5,
  identity: 5,
  contact: 5,
  companions: 6,
  group: 7,
  payment: 7,
};

/** How many steps the progress bar shows. */
export const progressSteps = 7;
