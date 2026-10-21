import type { PmsAgentAbilities, PmsAgentActivity } from './agent/agent';

/** A browser tab DiAgent works in, or offers to: its title and address. */
export type PmsSourceTab = { id: number; title: string; url: string };

/**
 * What DiAgent knows of the hotel's PMS on this device. `origin` is the PMS address it was connected to; `active` says
 * whether that origin has an active recipe (`null` until asked); `source` is the PMS tab it reads; `waiting` is the
 * login tab DiAgent opened, until the person signs in; `syncedAt` is when the hotel's catalog was last brought in line,
 * by any device (StayFlow keeps it).
 */
export type PmsSyncState = {
  activity: PmsAgentActivity;
  origin: string | null;
  active: boolean | null;
  source: PmsSourceTab | null;
  waiting: boolean;
  syncedAt: number | null;
  /** The currency the PMS showed at the hotel's last sync is not VND. */
  foreignCurrency: boolean;
  running: boolean;
};

/** The port the DiAgent widget drives; the app implements it over its background worker. */
export interface PmsSyncControl {
  /** What the person may have DiAgent do, and the hotel's time zone for the daily reading; it may run that now. */
  arm(abilities: PmsAgentAbilities, timeZone: string): Promise<void>;
  /** Opens the PMS's login address in a new tab; DiAgent connects once the person has signed in there. */
  openLogin(loginUrl: string): Promise<void>;
  /** Shows the PMS tab again (opening the connected PMS when it was closed), for the person to sign in. */
  showPms(): Promise<void>;
  /** The browser tab the person looks at, offered as the hotel's PMS; `null` when it is not a web page. */
  candidate(): Promise<PmsSourceTab | null>;
  /** Connects DiAgent to the PMS in `tab`: it reads by the active recipe, or learns one when there is none. */
  connect(tab: PmsSourceTab): Promise<void>;
  /** Confirms what DiAgent learned and read; the recipe becomes active and the reading is imported. */
  confirm(): Promise<void>;
  /** Learns the PMS again from the start, dropping what was learned and not confirmed. */
  relearn(): Promise<void>;
  /** Reads the PMS by the active recipe now. */
  syncNow(): Promise<void>;
  stop(): Promise<void>;
  read(): Promise<PmsSyncState>;
  subscribe(listener: () => void): () => void;
}
