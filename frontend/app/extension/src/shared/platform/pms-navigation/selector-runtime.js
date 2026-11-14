/* global cssSelectorGenerator, document */
// Appended inside the isolated runtime closure. The library owns generation;
// this adapter only constrains inputs, records shadow scopes and verifies output.
export default (() => {
  const cache = new WeakMap();
  const allowedAttributes = new Set([
    'name',
    'role',
    'aria-label',
    'title',
    'href',
    'type',
    'data-testid',
    'data-test',
    'data-qa',
    'data-cy',
    'data-id',
    'data-key',
    'data-record-id',
  ]);
  const blacklist = (selector) => {
    // UUID-shaped IDs are commonly regenerated per render. Match the UUID tail
    // too: CSS escapes an initial digit, so the leading group may be escaped.
    if (selector.startsWith('#') && /(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/iu.test(selector)) return true;
    if (!selector.startsWith('[')) return false;
    const match = selector.match(/^\[([\w-]+)=/u);
    // Presence-only attributes and action state (selected/expanded/disabled)
    // do not identify a control across renders.
    return !match || !allowedAttributes.has(match[1]);
  };
  const resolve = (path, root = document) => {
    if (!Array.isArray(path) || !path.length || path.length > 8) return undefined;
    let element;
    for (let i = 0; i < path.length; i++) {
      if (typeof path[i] !== 'string' || path[i].length > 2000 || /:nth-|:first-|:last-|:only-/u.test(path[i]))
        return undefined;
      const matches = root.querySelectorAll(path[i]);
      if (matches.length !== 1) return undefined;
      element = matches[0];
      if (i < path.length - 1) {
        root = element.shadowRoot;
        if (!root) return undefined;
      }
    }
    return element;
  };
  const generate = (element) => {
    const previous = cache.get(element);
    if (previous && resolve(previous) === element) return previous;
    const path = [];
    let current = element;
    try {
      while (current) {
        const root = current.getRootNode();
        const selector = cssSelectorGenerator.getCssSelector(current, {
          ...(root.host ? { root } : {}),
          ignoreGeneratedClassNames: true,
          blacklist: [blacklist],
          maxCombinations: 64,
          maxCandidates: 128,
        });
        if (!selector || selector.length > 2000 || /:nth-|:first-|:last-|:only-/u.test(selector)) return null;
        path.unshift(selector);
        if (path.length > 8) return null;
        current = root.host;
      }
      if (resolve(path) !== element) return null;
      cache.set(element, path);
      return path;
    } catch {
      return null;
    }
  };
  // Attributes a page author set to identify a control. Values regenerated per
  // render (UUIDs) and oversized values never identify anything across visits.
  const identityAttributes = ['id', 'name', 'data-testid', 'data-test', 'data-qa', 'data-cy', 'aria-label', 'title'];
  const attributes = (element) => {
    const result = {};
    for (const key of identityAttributes) {
      const value = element.getAttribute(key)?.replace(/\s+/gu, ' ').trim();
      if (value && value.length <= 200 && !/(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/iu.test(value)) result[key] = value;
    }
    return result;
  };
  return { generate, resolve, attributes };
})();
