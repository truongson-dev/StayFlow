import type { HelpContent } from './help-content';

/** The "?" help is a desktop web control (hover, focus, top-layer popover); a phone screen carries no such icon. */
export const HelpTip: (props: { subject: string; help: HelpContent }) => null = () => null;
