// Every app counts its own failures at this route with only a kind (frontend/README.md, "X-StayFlow-Client"). A
// fixture that provokes a failure records the kinds and the test asserts them; one that does not leaves the route to
// its own "unexpected request" bookkeeping, so a surprise report still fails it.
export const CLIENT_REPORT_PATH = '/api/telemetry/client-errors';

export function isClientReport(method, path) {
  return method === 'POST' && path === CLIENT_REPORT_PATH;
}

/** The kind of one report body; a body that is not exactly `{ kind: string }` is a bug of the app and throws. */
export function readClientReportKind(body) {
  const report = JSON.parse(body);
  const keys = Object.keys(report);
  if (keys.length !== 1 || keys[0] !== 'kind' || typeof report.kind !== 'string')
    throw new Error(`A client report carries only a kind, got ${keys.join(', ')}`);
  return report.kind;
}

/**
 * For a catch-all `route` handler of a fixture that answers the whole API itself: answers the app's client-error
 * report, pushes its kind to `reports` and says whether the request was one. Elsewhere use `recordClientReports`.
 */
export async function answerClientReport(route, reports) {
  const request = route.request();
  if (!isClientReport(request.method(), new URL(request.url()).pathname)) return false;
  reports.push(readClientReportKind(request.postData() ?? ''));
  await route.fulfill({ status: 204 });
  return true;
}

/**
 * Answers the app's client-error reports of `page` and collects their kinds into `reports`, shared by every page of
 * one test. Playwright tries the newest route first, so register it after the page's own catch-all API route, which
 * would otherwise take the report as an unexpected request.
 */
export async function recordClientReports(page, reports = []) {
  await page.route(`**${CLIENT_REPORT_PATH}`, (route) => answerClientReport(route, reports));
  return reports;
}
