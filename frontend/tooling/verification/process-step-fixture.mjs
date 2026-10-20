// The BPMN case endpoints of the analytic context, as the backend answers them, for the fixtures that serve a whole
// screen over synthetic HTTP. A screen reports its moments there without ever blocking itself, so a fixture that does
// not answer would still let the screen work; answering it lets a test say which moments the screen reported.
const SUBJECT_TYPES = ['BOOKING', 'RESERVATION', 'BOOKING_ROOM', 'CHECKIN_GROUP', 'ARRIVAL'];
const LIFECYCLES = ['SCHEDULE', 'START', 'COMPLETE', 'ATE_ABORT'];
const filled = (value) => typeof value === 'string' && value.length > 0;

/** Every call of the case endpoints (the guest's request case included); a fixture's "must not write" checks leave these out, they are not business writes. */
export function isProcessStepRequest(path) {
  return /^\/api\/analytic\/accommodations\/[^/]+\/(process-cases(\/[^/]+\/(steps|abandon))?|guest-service-requests)$/.test(
    path,
  );
}

/**
 * One fixture's cases. `answer` takes a request and returns `{ status, json }`, or `null` when the request is not one of
 * the case endpoints or its body is not what the contract takes (the fixture then reports it as an unexpected request).
 * `cases` and `steps` are what the screen reported, in order; a step carries its `caseId` and the case's `processId`.
 * `abandons` are the guest's dismissals of a checkout confirmation (`{ caseId, reason, ended }`; `ended` is whether the
 * case held nothing but the guest's started step, as the backend decides).
 * `open` is another screen's call, made before the one under test (the guest's checkout request opens the stay's case).
 */
export function createProcessStepFixture({ now, version = 2 }) {
  const cases = [];
  const steps = [];
  const abandons = [];
  /** A subject has one open case per process: asking again answers with it, as the backend does. */
  const open = (processId, subject) => {
    const known = cases.find(
      (item) =>
        !item.ended &&
        item.processId === processId &&
        item.subject?.type === subject.type &&
        item.subject?.id === subject.id,
    );
    if (known) return { opened: known.opened, created: false };
    const opened = { processId, version, caseId: `case-${cases.length + 1}`, openedAt: now };
    cases.push({ processId, subject, opened });
    return { opened, created: true };
  };
  const answer = ({ method, path, body }) => {
    if (method !== 'POST' || !isProcessStepRequest(path)) return null;
    // The guest's request form opens its own case, which belongs to no subject; its steps are taken as any other's.
    if (path.endsWith('/guest-service-requests')) {
      const opened = {
        processId: 'Process_GuestServiceRequest',
        version,
        caseId: `case-${cases.length + 1}`,
        openedAt: now,
      };
      cases.push({ processId: opened.processId, subject: null, opened });
      return { status: 201, json: { processId: opened.processId, processVersion: version, caseId: opened.caseId } };
    }
    const abandonOf = /\/process-cases\/([^/]+)\/abandon$/.exec(path);
    if (abandonOf) {
      const owner = cases.find((item) => item.opened.caseId === decodeURIComponent(abandonOf[1]));
      if (!owner || body?.processId !== owner.processId || body?.reason !== 'guest_cancelled') return null;
      const mine = steps.filter((step) => step.caseId === owner.opened.caseId);
      const ended =
        !owner.ended &&
        mine.length > 0 &&
        mine.every((step) => step.elementId === 'Task_GuestRequestPWA') &&
        mine.at(-1).lifecycle === 'START';
      if (ended) owner.ended = true;
      abandons.push({ caseId: owner.opened.caseId, reason: body.reason, ended });
      return { status: 200, json: { processId: owner.processId, caseId: owner.opened.caseId, abandoned: ended } };
    }
    const stepOf = /\/process-cases\/([^/]+)\/steps$/.exec(path);
    if (!stepOf) {
      const subject = body?.subject;
      if (!filled(body?.processId) || !SUBJECT_TYPES.includes(subject?.type) || !filled(subject?.id)) return null;
      const { opened, created } = open(body.processId, subject);
      return { status: created ? 201 : 200, json: { ...opened, created } };
    }
    const owner = cases.find((item) => item.opened.caseId === decodeURIComponent(stepOf[1]));
    if (
      !owner ||
      body?.processId !== owner.processId ||
      !filled(body?.elementId) ||
      !LIFECYCLES.includes(body?.lifecycle) ||
      !Number.isInteger(body?.clientSeq)
    )
      return null;
    steps.push({ caseId: owner.opened.caseId, subject: owner.subject, ...body });
    return { status: 200, json: { applied: true } };
  };
  /** `answer` for a Playwright route: fulfils the request and says whether it was one of the case endpoints. */
  const answerRoute = async (route) => {
    const request = route.request();
    const reply = answer({
      method: request.method(),
      path: new URL(request.url()).pathname,
      body: request.postData() ? request.postDataJSON() : null,
    });
    if (!reply) return false;
    await route.fulfill({ status: reply.status, json: reply.json });
    return true;
  };
  return { cases, steps, abandons, open, answer, answerRoute };
}
