import { performance } from 'node:perf_hooks';
// Experimental, report-only TypeScript dependency analysis. Never changes CI selection.
import ts from 'typescript';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { createRequire, isBuiltin } from 'node:module';

const sourcePattern = /\.(?:ts|tsx|js|jsx|mjs)$/;
const excluded = new Set(['node_modules', 'dist', 'build', 'android', 'ios', 'coverage']);
export const isTest = (file) => /\.(?:test|spec)\.(?:ts|tsx|js|mjs)$/.test(file);

export function sourceFiles(root) {
  const files = [];
  function walk(directory) {
    if (!existsSync(directory)) return;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || excluded.has(entry.name) || entry.isSymbolicLink()) continue;
      const file = resolve(directory, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (sourcePattern.test(file) && !file.endsWith('.d.ts')) files.push(file);
    }
  }
  for (const folder of ['app', 'packages', 'tooling']) walk(resolve(root, folder));
  return files.sort();
}

function pureInitializer(node) {
  if (!node) return true;
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isLiteralExpression(node)) return true;
  if ([ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(node.kind))
    return true;
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node))
    return pureInitializer(node.expression);
  return false; // Calls, references, classes and object initializers may execute observable code.
}

function definition(statement) {
  return (
    ts.isFunctionDeclaration(statement) ||
    ts.isClassDeclaration(statement) ||
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isEnumDeclaration(statement) ||
    ts.isVariableStatement(statement)
  );
}

export function buildGraph(root, overrides = {}) {
  root = resolve(root);
  const begin = performance.now();
  const files = sourceFiles(root).filter((file) => overrides[relative(root, file)] !== null);
  for (const [file, text] of Object.entries(overrides)) {
    const absolute = resolve(root, file);
    if (text !== null && !files.includes(absolute)) files.push(absolute);
  }
  const texts = new Map(files.map((file) => [file, overrides[relative(root, file)] ?? readFileSync(file, 'utf8')]));
  const options = {
    allowJs: true,
    checkJs: false,
    noEmit: true,
    skipLibCheck: true,
    noLib: true,
    types: [],
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.Preserve,
  };
  const host = ts.createCompilerHost(options);
  const originalRead = host.readFile.bind(host);
  host.readFile = (file) => texts.get(resolve(file)) ?? originalRead(file);
  const originalExists = host.fileExists.bind(host);
  host.fileExists = (file) =>
    overrides[relative(root, resolve(file))] === null ? false : texts.has(resolve(file)) || originalExists(file);
  // Analyze repository source only, not the entire framework/type dependency tree.
  // External semantics are deliberately not claimed by this report-only prototype.
  const originalSource = host.getSourceFile.bind(host);
  host.getSourceFile = (file, languageVersion, onError, shouldCreateNewSourceFile) =>
    texts.has(resolve(file))
      ? originalSource(file, languageVersion, onError, shouldCreateNewSourceFile)
      : ts.createSourceFile(file, '', languageVersion);
  const configs = new Map();
  const diagnostics = [];
  const assetImports = [];
  function resolveAsset(name, containingFile) {
    const resource = name.replace(/\?url$/, '');
    if (!/\.(?:css|woff2?|ttf|otf)$/.test(resource)) return null;
    try {
      const path = resource.startsWith('.')
        ? resolve(dirname(containingFile), resource)
        : createRequire(containingFile).resolve(resource);
      return existsSync(path) ? path : null;
    } catch {
      return null;
    }
  }
  function configFor(file) {
    let directory = dirname(file);
    while (directory.startsWith(root) && directory !== dirname(root)) {
      const config = resolve(directory, 'tsconfig.json');
      if (existsSync(config)) {
        if (!configs.has(config)) {
          const parsed = ts.readConfigFile(config, host.readFile);
          const result = ts.parseJsonConfigFileContent(parsed.config ?? {}, ts.sys, directory);
          configs.set(config, { ...options, ...result.options });
          if (parsed.error) diagnostics.push({ file: relative(root, config), reason: 'invalid-tsconfig' });
        }
        return configs.get(config);
      }
      directory = dirname(directory);
    }
    return options;
  }
  host.resolveModuleNames = (names, containingFile) =>
    names.map((name) => ts.resolveModuleName(name, containingFile, configFor(containingFile), host).resolvedModule);
  const program = ts.createProgram(files, options, host);
  const checker = program.getTypeChecker();
  const nodes = {};
  const edges = new Map();
  const imports = [];
  const owners = new Map();
  const printer = ts.createPrinter({ removeComments: true });
  const addEdge = (consumer, dependency) => {
    if (consumer && dependency && consumer !== dependency)
      edges.set(`${consumer}\0${dependency}`, [consumer, dependency]);
  };
  const sources = program.getSourceFiles().filter((file) => texts.has(resolve(file.fileName)));
  for (const source of sources) {
    const file = relative(root, source.fileName);
    nodes[`${file}#module`] = { file, kind: 'module', text: '' };
    for (const [index, statement] of source.statements.entries()) {
      const name =
        statement.name?.getText(source) ??
        (ts.isVariableStatement(statement)
          ? statement.declarationList.declarations.map((d) => d.name.getText(source)).join(',')
          : `${ts.SyntaxKind[statement.kind]}:${index}`);
      const id = `${file}#${name}`;
      nodes[id] = {
        file,
        kind: definition(statement) ? 'definition' : 'execution',
        text: printer.printNode(ts.EmitHint.Unspecified, statement, source),
      };
      owners.set(statement, id);
      if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) nodes[id].kind = 'link';
      else if (
        !definition(statement) ||
        ts.isClassDeclaration(statement) ||
        ts.isEnumDeclaration(statement) ||
        (ts.isVariableStatement(statement) &&
          statement.declarationList.declarations.some((d) => !pureInitializer(d.initializer)))
      )
        addEdge(`${file}#module`, id);
      if (isTest(file)) addEdge(`${file}#test`, id);
    }
    if (isTest(file)) {
      nodes[`${file}#test`] = { file, kind: 'test', text: '' };
      addEdge(`${file}#test`, `${file}#module`);
    }
    for (const diagnostic of program.getSyntacticDiagnostics(source))
      diagnostics.push({ file, reason: `syntax:${diagnostic.code}` });
  }
  function owner(node) {
    while (node && !owners.has(node)) node = node.parent;
    return owners.get(node);
  }
  for (const source of sources) {
    const file = relative(root, source.fileName);
    for (const statement of source.statements) {
      const id = owners.get(statement);
      if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) {
        const specifier = statement.moduleSpecifier;
        if (specifier && ts.isStringLiteral(specifier)) {
          const resolved = ts.resolveModuleName(
            specifier.text,
            source.fileName,
            configFor(source.fileName),
            host,
          ).resolvedModule;
          const asset = !resolved && resolveAsset(specifier.text, source.fileName);
          if (asset) assetImports.push([file, relative(root, asset)]);
          if (!resolved && !asset && !isBuiltin(specifier.text))
            diagnostics.push({ file, reason: `unresolved-import:${specifier.text}` });
          else if (resolved) {
            const dependency = relative(root, resolved.resolvedFileName);
            if (nodes[`${dependency}#module`]) {
              imports.push([file, dependency]);
              if (!statement.isTypeOnly && !statement.importClause?.isTypeOnly)
                addEdge(`${file}#module`, `${dependency}#module`);
            }
          }
        }
        continue; // Named usage resolves through the checker, not every export in the barrel.
      }
      function visit(node) {
        if (ts.isIdentifier(node)) {
          const visited = new Set();
          function reference(symbol, expandNamespace) {
            if (!symbol || visited.has(symbol)) return;
            visited.add(symbol);
            if (symbol.flags & ts.SymbolFlags.Alias) {
              reference(checker.getAliasedSymbol(symbol), expandNamespace);
              return;
            }
            for (const declaration of symbol.declarations ?? []) addEdge(id, owner(declaration));
            if (expandNamespace && symbol.flags & ts.SymbolFlags.Module)
              for (const exported of checker.getExportsOfModule(symbol)) reference(exported, true);
          }
          // ns.money resolves precisely via the property identifier. Passing ns,
          // destructuring it or ns[key] can use any export: keep the entire namespace.
          const namedReceiver = ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node;
          reference(checker.getSymbolAtLocation(node), !namedReceiver);
          if (ts.isShorthandPropertyAssignment(node.parent))
            reference(checker.getShorthandAssignmentValueSymbol(node.parent), true);
        }
        if (
          ts.isCallExpression(node) &&
          (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
            node.expression.getText(source) === 'eval' ||
            node.expression.getText(source) === 'require')
        )
          diagnostics.push({ file, node: id, reason: 'dynamic-loading-or-eval' });
        ts.forEachChild(node, visit);
      }
      visit(statement);
    }
  }
  return {
    version: 1,
    nodes,
    edges: [...edges.values()],
    imports,
    assetImports,
    diagnostics,
    metrics: {
      files: sources.length,
      nodes: Object.keys(nodes).length,
      edges: edges.size,
      seconds: (performance.now() - begin) / 1000,
      rssMiB: process.memoryUsage().rss / 1048576,
    },
  };
}
