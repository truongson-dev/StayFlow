import { readFileSync } from 'node:fs';
import path from 'node:path';

const ranks = { shared: 0, entities: 1, features: 2, widgets: 3, pages: 4, app: 5 };
const root = path.resolve(import.meta.dirname, '../..');
// A @di/ui subpath is public exactly when packages/ui/package.json exports it, so the rule cannot drift from the package.
const uiExports = JSON.parse(readFileSync(path.join(root, 'packages/ui/package.json'), 'utf8')).exports;
export const uiEntrypoints = new Set(
  Object.keys(uiExports)
    .map((key) => key.replace(/^\.\/?/, ''))
    .filter((key) => key && !key.includes('/')),
);
// The files those subpaths point at. A script that cannot resolve the package name reaches them by relative path.
const uiExportedFiles = new Set(
  Object.values(uiExports).map((file) => file.replace(/^\.\//, '').replace(/\.[cm]?[jt]sx?$/, '')),
);

// Native, browser, framework and realtime SDKs a headless business slice reaches only through a platform port.
const platformSdk =
  /^(?:react-native(?:[-/]|$)|@react-native|expo(?:-|\/|$)|@expo\/|wxt(?:\/|$)|@wxt-dev\/|react-dom(?:\/|$)|next(?:\/|$)|@next\/|livekit-client(?:\/|$)|@livekit\/)/;

function location(filename) {
  const relative = path.relative(root, filename).replaceAll('\\', '/');
  const parts = relative.split('/');
  if (parts[0] === 'tooling') {
    // Verification and build scripts consume the packages and apps the way an application does, through public indexes.
    return { layer: 'app', owner: 'tooling', parts: parts.slice(1), tooling: true };
  }
  if (parts[0] === 'packages' && parts[1] === 'ui') {
    return { layer: 'shared', owner: 'packages/ui', parts: parts.slice(2), ui: true };
  }
  if (parts[0] === 'packages' && parts[1] in ranks) {
    return {
      layer: parts[1],
      slice: parts[2],
      owner: `packages/${parts[1]}/${parts[2]}`,
      parts: parts.slice(3),
      shared: true,
    };
  }
  if (parts[0] === 'app' && ['extension', 'mobile', 'pwa', 'console'].includes(parts[1])) {
    if (parts[2] === 'src' && parts[3] in ranks) {
      return {
        layer: parts[3],
        slice: parts[4],
        owner: parts.slice(0, 5).join('/'),
        parts: parts.slice(5),
        application: parts[1],
        source: true,
      };
    }
    const framework =
      (['mobile', 'pwa', 'console'].includes(parts[1]) && parts[2] === 'app') ||
      (parts[1] === 'console' && parts[2] === 'pages') ||
      (parts[1] === 'extension' && parts[2] === 'entrypoints');
    return {
      layer: 'app',
      owner: parts.slice(0, 3).join('/'),
      parts: [],
      application: parts[1],
      framework,
      layout: /^_layout\./.test(parts.at(-1)),
      unknownSource: parts[2] === 'src' || (parts[1] === 'pwa' && parts[2] === 'pages'),
    };
  }
  return null;
}

export function checkImport(filename, source) {
  const from = location(filename);
  if (!from) return null;
  if (from.unknownSource) return 'Application source belongs in an FSD layer; reusable UI belongs in @di/ui.';
  if (from.shared && platformSdk.test(source)) {
    return 'Business slices cannot import native, browser or framework SDKs; use a platform port.';
  }
  if (from.shared && /^(?:tamagui(?:\/|$)|@tamagui\/)/.test(source))
    return 'Business slices cannot depend on UI packages.';
  if (from.application && /^(?:tamagui(?:\/|$)|@tamagui\/)/.test(source))
    return 'Applications consume the shared design system through @di/ui.';
  let target;
  if (source === '@di/ui' || source.startsWith('@di/ui/')) {
    target = path.join(root, 'packages/ui', source.slice('@di/ui'.length));
  } else if (source.startsWith('@repo/')) {
    const [layer, ...rest] = source.slice(6).split('/');
    target = path.join(
      root,
      ['extension', 'mobile', 'pwa', 'console'].includes(layer) ? 'app' : 'packages',
      layer,
      ...rest,
    );
  } else if (
    from.application &&
    (source.startsWith('@/') || (from.application === 'extension' && source.startsWith('~/')))
  ) {
    target = path.join(root, 'app', from.application, 'src', source.slice(2));
  } else if (from.application === 'extension' && /^(?:@@|~~)\//.test(source)) {
    target = path.join(root, 'app/extension', source.slice(source.indexOf('/') + 1));
  } else if (source.startsWith('.') || path.isAbsolute(source)) {
    target = path.resolve(path.dirname(filename), source);
  } else return null;
  const to = location(target);
  if (!to) return null;
  if (from.ui && (to.shared || to.application))
    return 'The shared UI library cannot depend on business slices or applications.';
  if (from.shared && to.ui) return 'Business slices cannot depend on UI packages.';
  if (to.shared && to.layer === 'shared' && to.slice === 'ui')
    return 'The UI library lives in @di/ui, not @repo/shared/ui.';
  if (from.shared && !to.shared) return 'Shared packages cannot import application code.';
  // Build and verification scripts are not a layer: they may be called from anywhere above the packages, and they drive
  // applications' own files, which have no public API for outside readers. Packages are still reached through indexes.
  if (to.tooling || (from.tooling && to.application)) return null;
  if (from.application && to.application && from.application !== to.application)
    return 'Applications must not import each other.';
  if (from.source && to.application && !to.source)
    return 'FSD source cannot import framework infrastructure or code outside its layers.';
  if (from.framework) {
    const layer = from.application === 'mobile' && !from.layout ? 'pages' : 'app';
    if (!to.source || to.layer !== layer) return `Framework entrypoints must delegate to the ${layer} layer.`;
  }
  if (to.ui) {
    if (
      !from.ui &&
      to.parts.length &&
      !(to.parts.length === 1 && (/^index(?:\.[cm]?[jt]sx?)?$/.test(to.parts[0]) || uiEntrypoints.has(to.parts[0]))) &&
      !(from.tooling && uiExportedFiles.has(to.parts.join('/').replace(/\.[cm]?[jt]sx?$/, '')))
    ) {
      return 'Import the shared UI public API through @di/ui.';
    }
    return null;
  }
  if (ranks[to.layer] > ranks[from.layer]) return `FSD dependency points upward: ${from.layer} -> ${to.layer}.`;
  if (from.owner !== to.owner) {
    if (from.layer === to.layer && !['shared', 'app'].includes(from.layer))
      return 'Peer slices must be composed by a higher layer.';
    // App and Shared have segments, not slices. Their internal segments may compose each other.
    const sameSegmentLayer =
      from.source &&
      to.source &&
      from.application === to.application &&
      from.layer === to.layer &&
      ['shared', 'app'].includes(to.layer);
    const buildConfig =
      from.application && !from.source && !from.framework && to.layer === 'app' && to.slice === 'config';
    if (
      !sameSegmentLayer &&
      !buildConfig &&
      to.parts.length &&
      !(to.parts.length === 1 && /^index(?:\.[cm]?[jt]sx?)?$/.test(to.parts[0]))
    ) {
      return 'Import the slice public index, not an internal file.';
    }
  }
  return null;
}

export default {
  meta: { type: 'problem', schema: [], messages: { boundary: '{{message}}' } },
  create(context) {
    function check(node) {
      if (typeof node.source?.value !== 'string') return;
      const message = checkImport(context.filename, node.source.value);
      if (message) context.report({ node, messageId: 'boundary', data: { message } });
    }
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
      TSImportType: check,
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'require')
          check({ ...node, source: node.arguments[0] });
      },
    };
  },
};
