/** Addressable screens, independent of the current person's grants. Unknown descendants are never a menu fallback. */
const routes = [
  /^\/$/,
  /^\/login(?:\/(?:admin|agency|staff))?$/,
  /^\/reset-password$/,
  /^\/account$/,
  /^\/hotel\/(?:dashboard|pricing|guests|inventory|einvoices|analytics|audit|settings|tasks)$/,
  /^\/hotel\/(?:bookings|reservations)(?:\/[^/]+)?$/,
  /^\/hotel\/finance(?:\/(?:cash-shifts|debts)(?:\/[^/]+)?)?$/,
  /^\/hotel\/reports(?:\/(?:closing|audit))?$/,
  /^\/owner\/(?:assistant|rooms|members|channels|settings|subscriptions|downloads)$/,
  /^\/owner\/rooms\/resolve\/[^/]+$/,
  /^\/owner\/workflow(?:\/[^/]+)?$/,
  /^\/owner\/tickets(?:\/(?:inbox\/)?[^/]+(?:\/[^/]+)?)?$/,
  /^\/owner\/tickets\/inbox$/,
  /^\/(?:admin|provider)\/(?:clients|permissions)(?:\/[^/]+)?$/,
  /^\/(?:admin|provider)\/(?:subscriptions|downloads|trial-requests)$/,
  /^\/(?:admin|provider)\/tickets(?:\/(?:inbox\/)?[^/]+(?:\/[^/]+)?)?$/,
  /^\/admin\/(?:agencies|app-updates|subscription-prices)$/,
  /^\/provider\/(?:team|conversation)$/,
];
export const isKnownConsolePath = (path: string): boolean => routes.some((route) => route.test(path));
