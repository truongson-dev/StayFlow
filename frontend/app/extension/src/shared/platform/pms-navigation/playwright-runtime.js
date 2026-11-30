/* global crypto, window, document, performance, PerformanceObserver, pmsCssSelectors */
// Appended to the locked Playwright injected script at build time. Runs in the
// extension's isolated world, not the PMS main world. No browser credentials.
{
  let injected;
  let sequence = 0;
  let current;
  let elements = new Map();
  let pendingHover;
  // The control a committed HOVER holds the pointer over, and that point in this frame's
  // viewport. Observations mark it while the point still lies inside its box, so an
  // opened hover menu names its own screen even when the menu covers the pointer.
  // Geometry, not `:hover`: Chromium can keep a hover menu open while
  // `matches(':hover')` reports nothing hovered.
  let held;
  // While DiAgent holds a hover, the person's own pointer moves must not close the menu:
  // trusted movement events away from the held point stop before the page sees them.
  // The engine's pointer stays on that point (CDP mouseMoved), so its events pass.
  const MOVEMENTS = [
    'mousemove',
    'mouseover',
    'mouseout',
    'mouseenter',
    'mouseleave',
    'pointermove',
    'pointerover',
    'pointerout',
    'pointerenter',
    'pointerleave',
  ];
  const ignoreForeignMovement = (event) => {
    if (!held || !event.isTrusted) return;
    if (Math.abs(event.clientX - held.x) <= 1 && Math.abs(event.clientY - held.y) <= 1) return;
    event.stopImmediatePropagation();
  };
  for (const type of MOVEMENTS) window.addEventListener(type, ignoreForeignMovement, true);
  let frame;
  const documentId = crypto.randomUUID();
  const initialize = (frameId) => {
    if (injected) {
      if (frame !== frameId) throw new Error('NAVIGATION_FRAME_CHANGED');
      return;
    }
    frame = frameId;
    const InjectedScript = module.exports.InjectedScript();
    injected = new InjectedScript(window, {
      isUnderTest: false,
      sdkLanguage: 'javascript',
      frameSeq: frameId,
      testIdAttributeName: 'data-testid',
      stableRafCount: 2,
      browserName: 'chromium',
      isUtilityWorld: true,
      customEngines: [],
    });
  };
  const capture = (frameId) => {
    initialize(frameId);
    const { json } = injected.ariaSnapshotJSON(document.body ?? document.documentElement, { mode: 'ai' });
    // The locked AI distiller can inline a text-only pointer child into its
    // generic parent and drop the child's ref from JSON. Restore only actual
    // visible pointer roots from Playwright's own observation/ref registry.
    // Never invent refs or redirect a parent ref to a different DOM element.
    const rendered = new Map();
    const index = (nodes) => {
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        if (node.ref) rendered.set(node.ref, node);
        if (node.children) index(node.children);
      }
    };
    index(json);
    const registry = injected._lastAriaSnapshotForQuery.refs;
    const pointerRoot = (element) => {
      if (window.getComputedStyle(element).cursor !== 'pointer') return false;
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (registry.has(parent) && window.getComputedStyle(parent).cursor === 'pointer') return false;
      }
      return true;
    };
    for (const [element, ref] of registry) {
      if (rendered.has(ref) || !pointerRoot(element) || element.closest('[aria-hidden="true"]')) continue;
      const identity = element._ariaRef;
      if (!identity || identity.ref !== ref || identity.role !== 'generic') continue;
      const text = (element.innerText ?? '').replace(/\s+/gu, ' ').trim();
      const restored = { role: identity.role, name: identity.name, text, ref, cursor: 'pointer' };
      let parent = element.parentElement;
      while (parent && !rendered.has(registry.get(parent))) parent = parent.parentElement;
      const container = parent && rendered.get(registry.get(parent));
      if (container) {
        if (container.text === text) delete container.text;
        (container.children ??= []).push(restored);
      } else json.push(restored);
      rendered.set(ref, restored);
    }
    const candidates = [];
    const observedElements = new Map();
    // A control keeps its nearest four ancestors; the dialog enclosing it leads them
    // however deep it sits, so the server sees confirmations and form submits in context.
    const visit = (nodes, ancestors = [], dialog = undefined) => {
      for (const node of nodes) {
        if (typeof node !== 'object' || node === null) continue;
        // Playwright's AI tree keeps text-only anchors as generic refs but can
        // omit their pointer affordance. Resolve that same ref, never a selector
        // inferred from the PMS, and include the observed affordance in the hash.
        if (node.ref && ['generic', 'row', 'cell', 'gridcell'].includes(node.role) && !node.cursor) {
          const target = injected.querySelector(injected.parseSelector(`aria-ref=${node.ref}`), document, true);
          if (target && pointerRoot(target)) node.cursor = 'pointer';
        }
        if (
          node.ref &&
          !node.disabled &&
          !node.ariaHidden &&
          ['button', 'link', 'tab', 'menuitem', 'treeitem', 'option', 'generic', 'row', 'cell', 'gridcell'].includes(
            node.role,
          )
        ) {
          if (!['generic', 'row', 'cell', 'gridcell'].includes(node.role) || node.cursor === 'pointer') {
            const element = injected.querySelector(injected.parseSelector(`aria-ref=${node.ref}`), document, true);
            if (!element) continue;
            observedElements.set(node.ref, element);
            if (['row', 'cell', 'gridcell'].includes(node.role) && !node.name) {
              const target = injected.querySelector(injected.parseSelector(`aria-ref=${node.ref}`), document, true);
              node.name = target ? injected.utils.getElementAccessibleNameText(target) : '';
              node.text = (target?.textContent ?? '').replace(/\s+/gu, ' ').trim();
            }
            candidates.push({
              ref: node.ref,
              frameId,
              role: node.role,
              name: node.name ?? '',
              text: node.text ?? '',
              url: node.url ?? '',
              // Generated paths and attributes are targeting data, not page state:
              // they stay out of the tree so they never change the page hash.
              selector: pmsCssSelectors.generate(element),
              attributes: pmsCssSelectors.attributes(element),
              ancestors: dialog && !ancestors.includes(dialog) ? [dialog, ...ancestors] : ancestors,
            });
          }
        }
        if (node.children) {
          const ancestor = { role: node.role, name: node.name ?? '' };
          const enclosing = node.role === 'dialog' || node.role === 'alertdialog' ? ancestor : dialog;
          visit(node.children, [...ancestors, ancestor].slice(-4), enclosing);
        }
      }
    };
    visit(json);
    elements = observedElements;
    const box = held?.element.isConnected && held.element.getBoundingClientRect();
    if (box && held.x >= box.left && held.x <= box.right && held.y >= box.top && held.y <= box.bottom) {
      for (const [ref, element] of observedElements) if (element === held.element) rendered.get(ref).hovered = true;
    } else held = undefined;
    // The route names the screen; the query string carries filters and record data.
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = url.hash.split('?')[0];
    current = { frameId, url: url.href, documentId, revision: ++sequence, tree: json, candidates };
    return current;
  };
  const prepare = async (request, hover) => {
    if (!current || request.documentId !== documentId || request.revision !== current.revision) {
      throw new Error('NAVIGATION_STALE_OBSERVATION');
    }
    const expected = current;
    const candidate = current.candidates.find((entry) => entry.ref === request.ref);
    if (!candidate) throw new Error('NAVIGATION_UNKNOWN_REF');
    const observed = elements.get(request.ref);
    if (!observed?.isConnected) throw new Error('NAVIGATION_STALE_REF');
    // A ref identifies the approved observation only. Persistent targeting uses
    // the generated CSS path; uncacheable controls may use this live element once.
    const element = candidate.selector ? pmsCssSelectors.resolve(candidate.selector) : observed;
    if (element !== observed) throw new Error('NAVIGATION_TARGET_CHANGED');
    if (!element?.isConnected) throw new Error('NAVIGATION_STALE_REF');
    if (injected.utils.getAriaRole(element) !== candidate.role && candidate.role !== 'generic') {
      throw new Error('NAVIGATION_TARGET_CHANGED');
    }
    const originalText = element.textContent;
    const originalHref = element.getAttribute('href');
    const contextIdentity = () => {
      const ancestors = [];
      for (let parent = element.parentElement; parent; parent = parent.parentElement ?? parent.getRootNode().host) {
        ancestors.push([injected.utils.getAriaRole(parent), injected.utils.getElementAccessibleNameText(parent)]);
      }
      return JSON.stringify(ancestors);
    };
    const originalContext = contextIdentity();
    const selectorStillMatches = () => !candidate.selector || pmsCssSelectors.resolve(candidate.selector) === element;
    const normalizedText = (value) => (value ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim();
    if (
      !selectorStillMatches() ||
      injected.utils.getElementAccessibleNameText(element) !== candidate.name ||
      (candidate.text && normalizedText(originalText) !== normalizedText(candidate.text)) ||
      (candidate.url && originalHref !== candidate.url)
    ) {
      throw new Error('NAVIGATION_TARGET_CHANGED');
    }
    await globalThis.__diRoomNavigationCursor?.move(element, candidate.name || candidate.text);
    const state = await injected.checkElementStates(element, ['visible', 'enabled', 'stable']);
    if (state) throw new Error('NAVIGATION_NOT_ACTIONABLE');
    if (current !== expected || !element.isConnected) throw new Error('NAVIGATION_STALE_OBSERVATION');
    if (
      injected.utils.getElementAccessibleNameText(element) !== candidate.name ||
      element.textContent !== originalText ||
      element.getAttribute('href') !== originalHref ||
      element.matches(':disabled') ||
      element.getAttribute('aria-disabled') === 'true'
    )
      throw new Error('NAVIGATION_TARGET_CHANGED');
    element.scrollIntoView({ block: 'center', inline: 'center' });
    const commit = () => {
      if (current !== expected || !element.isConnected) throw new Error('NAVIGATION_STALE_OBSERVATION');
      if (
        !selectorStillMatches() ||
        contextIdentity() !== originalContext ||
        element.textContent !== originalText ||
        element.getAttribute('href') !== originalHref ||
        injected.utils.getElementAccessibleNameText(element) !== candidate.name ||
        element.matches(':disabled') ||
        element.getAttribute('aria-disabled') === 'true'
      ) {
        throw new Error('NAVIGATION_TARGET_CHANGED');
      }
      const bounds = element.getBoundingClientRect();
      let point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      if (injected.expectHitTarget(point, element) !== 'done') throw new Error('NAVIGATION_TARGET_COVERED');
      const local = point;
      // CDP coordinates are relative to the main frame. Only traverse readable,
      // untransformed same-origin frame containers; reject unknown geometry.
      if (hover) {
        let view = window;
        while (view !== view.top) {
          const container = view.frameElement;
          if (
            !container ||
            view.parent.location.origin !== window.location.origin ||
            view.parent.getComputedStyle(container).transform !== 'none'
          )
            throw new Error('NAVIGATION_FRAME_GEOMETRY');
          const outer = container.getBoundingClientRect();
          point = { x: outer.x + container.clientLeft + point.x, y: outer.y + container.clientTop + point.y };
          const hit = view.parent.document.elementFromPoint(point.x, point.y);
          if (hit !== container) throw new Error('NAVIGATION_TARGET_COVERED');
          view = view.parent;
        }
      }
      let activationTarget = element;
      if (!hover && candidate.role === 'row') {
        // Delegated grids commonly require event.target to be the hit cell,
        // not the row itself. Keep the approved ref as the containment boundary;
        // never activate an independently meaningful control nested in the row.
        const hit = document.elementFromPoint(point.x, point.y);
        if (!hit || !element.contains(hit)) throw new Error('NAVIGATION_TARGET_COVERED');
        const independentRoles = new Set([
          'button',
          'link',
          'checkbox',
          'radio',
          'switch',
          'textbox',
          'combobox',
          'listbox',
          'option',
          'slider',
          'spinbutton',
          'menuitem',
          'menuitemcheckbox',
          'menuitemradio',
          'tab',
          'treeitem',
        ]);
        for (let child = hit; child && child !== element; child = child.parentElement) {
          if (independentRoles.has(injected.utils.getAriaRole(child)) || child.isContentEditable) {
            throw new Error('NAVIGATION_TARGET_CHANGED');
          }
        }
        activationTarget = hit;
      }
      current = undefined;
      held = hover ? { element, x: local.x, y: local.y } : undefined;
      if (!hover) {
        globalThis.__diRoomNavigationCursor?.click();
        activationTarget.click();
      }
      return point;
    };
    return commit;
  };
  globalThis.__stayflowPmsNavigationV1 = {
    snapshot: capture,
    cancel() {
      current = undefined;
      elements.clear();
      pendingHover = undefined;
      held = undefined;
      globalThis.__diRoomNavigationCursor?.dismiss();
    },
    async settle(frameId, resourceQuiet = 0) {
      initialize(frameId);
      const started = Date.now();
      const deadline = started + 5000;
      // Pages fill in stages: a form shows, then each field's value arrives with its
      // own request ("" -> "Nghệ An" -> "Tỉnh Nghệ An", gaps near 400 ms). The quiet
      // window grows to twice the longest pause seen between changes, so one pause is
      // not read as the end. The background watches this tab's own-origin requests
      // that are still in flight; this document alone sees what completes from ANY
      // origin (a CDN script, an API on a sibling host), so every such completion
      // restarts a `resourceQuiet` ms window here. ARIA evidence stays the truth: at
      // the cap, a tree quiet for the base window is settled even if the page keeps
      // polling.
      // A page whose top frame shows nothing has not rendered yet: a single-page PMS
      // boots on an empty body, then its script renders the page or sends a
      // signed-out tab to its login page (KiotViet: some 500 ms). Inner frames may be
      // empty for good (a blank iframe), so only the top frame waits for content.
      const BASE = 250;
      let resourceDone = 0;
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (['fetch', 'xmlhttprequest', 'script'].includes(entry.initiatorType))
            resourceDone = Math.max(resourceDone, performance.timeOrigin + entry.responseEnd);
        }
      });
      observer.observe({ type: 'resource', buffered: true });
      try {
        let previous;
        let changed = started;
        let longestPause = 0;
        while (Date.now() < deadline) {
          // Animated CSS classes are not UI state. Wait for the ARIA evidence to
          // settle; click still checks visibility, enabled state, layout and hit
          // target immediately before dispatch. The time budget stays bounded.
          const signature = JSON.stringify(
            injected.ariaSnapshotJSON(document.body ?? document.documentElement, { mode: 'ai' }).json,
          );
          const now = Date.now();
          if (signature !== previous) {
            if (previous !== undefined) longestPause = Math.max(longestPause, now - changed);
            previous = signature;
            changed = now;
          }
          const quiet = Math.min(1000, Math.max(BASE, 2 * longestPause));
          const rendered = frameId !== 0 || signature !== '[]';
          if (rendered && now - changed >= quiet && now - Math.min(resourceDone, now) >= resourceQuiet) return;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        if (Date.now() - changed >= BASE) return;
        throw new Error('NAVIGATION_SETTLE_TIMEOUT');
      } finally {
        observer.disconnect();
      }
    },
    // Brings this frame's lists to their end, as a person scrolls to load more: each scrollable area and the page
    // itself to its bottom. Nothing is pressed or typed. A document not shown runs no rendering, so lists that load
    // as they come into view do not load: it reports that instead of scrolling.
    scroll() {
      if (document.visibilityState !== 'visible') return { shown: false };
      const page = document.scrollingElement ?? document.documentElement;
      const areas = [page];
      for (const element of document.querySelectorAll('*')) {
        if (element === page || element.scrollHeight <= element.clientHeight + 1) continue;
        if (/(auto|scroll|overlay)/.test(window.getComputedStyle(element).overflowY)) areas.push(element);
      }
      for (const area of areas) area.scrollTop = area.scrollHeight;
      return { shown: true };
    },
    async click(request) {
      const commit = await prepare(request, false);
      commit();
      return { clicked: true };
    },
    async prepareHover(request) {
      pendingHover = undefined;
      const commit = await prepare(request, true);
      const ticket = crypto.randomUUID();
      pendingHover = { ticket, commit };
      return { ticket };
    },
    commitHover(ticket) {
      if (!pendingHover || pendingHover.ticket !== ticket) throw new Error('NAVIGATION_STALE_OBSERVATION');
      const pending = pendingHover;
      pendingHover = undefined;
      return pending.commit();
    },
  };
}
