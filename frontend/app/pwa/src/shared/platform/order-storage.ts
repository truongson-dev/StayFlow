import { createTabStorage } from './tab-storage';

/** Pending order body and key only, scoped to this tab. Never store guest credentials here. */
export const guestOrderStorage = createTabStorage('Order');
