/** Where an Owner manages the hotel's plan: the Console Owner page the extension and mobile apps open. The build supplies the Console base, including its deployment path. */
export function ownerSubscriptionUrl(consoleUrl: string, accommodationId: string): string {
  const url = new URL(`${consoleUrl.replace(/\/+$/, '')}/owner/subscriptions`);
  url.searchParams.set('accommodationId', accommodationId);
  return url.toString();
}
