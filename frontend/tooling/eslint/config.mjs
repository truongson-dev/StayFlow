import { readFileSync } from 'node:fs';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import boundaries from './boundaries.mjs';
import formActions from './form-actions.mjs';

/** `x.code` or `x?.code`: where an API failure carries its backend code. */
const codeOf = (node) =>
  `:matches([${node}.type='MemberExpression'][${node}.property.name='code'], [${node}.type='ChainExpression'][${node}.expression.property.name='code'])`;
/** An UPPER_SNAKE literal shaped like a backend error code; `ERR_*` names platform errors, not API codes. */
const codePattern = '/^(?!ERR_)[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/';
const codeLiteral = (node) => `[${node}.type='Literal'][${node}.value=${codePattern}]`;
/**
 * The catalogued codes as one pattern. `switch` and `includes` also run over domain unions that happen to be called
 * `code` (analytics notices, import problems), which are not API failures; a catalogued literal always is one.
 */
const catalogPattern = `/^(?:${[
  ...readFileSync(new URL('../../packages/shared/api/error-codes.ts', import.meta.url), 'utf8').matchAll(
    /^ {2}'([A-Z0-9_]+)',$/gm,
  ),
]
  .map((match) => match[1])
  .join('|')})$/`;
const catalogLiteral = (node) => `[${node}.type='Literal'][${node}.value=${catalogPattern}]`;
const catalogMessage =
  'Compare backend error codes through apiErrorCode() or isApiErrorCode() from @repo/shared/api, so the literal is checked against the catalog.';
/**
 * A raw code literal is a free string the catalog cannot check; compare `apiErrorCode(error)` instead. Covers
 * `x.code === 'A_B'`, `['A_B', ...].includes(x.code)`, `switch (x.code) { case 'A_B': }` and destructuring `code` out
 * of a failure (`const { code } = error.error`), whose later comparisons no selector can tie back to a failure.
 */
const literalErrorCode = [
  {
    selector: `BinaryExpression[operator=/^[!=]==$/]:matches(${codeOf('left')}${codeLiteral('right')}, ${codeLiteral('left')}${codeOf('right')})`,
    message: catalogMessage,
  },
  {
    selector: `CallExpression[callee.property.name='includes'][callee.object.type='ArrayExpression'][callee.object.elements.0.value=${catalogPattern}]:matches(${codeOf('arguments.0')}, ${codeOf('arguments.0.left')})`,
    message: catalogMessage,
  },
  {
    selector: `VariableDeclarator[init.property.name='error'] > ObjectPattern > Property[key.name='code']`,
    message: 'Read an API failure code with apiErrorCode() from @repo/shared/api, not by destructuring `error.error`.',
  },
  {
    selector: `SwitchStatement${codeOf('discriminant')} > SwitchCase${catalogLiteral('test')}`,
    message: catalogMessage,
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.wxt/**',
      '**/.next/**',
      '**/.output/**',
      '**/.expo/**',
      '**/dist/**',
      '**/.turbo/**',
      '**/android/**',
      '**/ios/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs,cjs}'],
    plugins: { architecture: { rules: { boundaries, 'form-actions': formActions } } },
    rules: {
      'architecture/boundaries': 'error',
      'architecture/form-actions': 'error',
      'no-restricted-syntax': ['error', ...literalErrorCode],
    },
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        URL: 'readonly',
        fetch: 'readonly',
        AbortController: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        __dirname: 'readonly',
        module: 'readonly',
        require: 'readonly',
      },
    },
  },
  {
    files: ['packages/{entities,features,shared}/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          globals: [
            'chrome',
            'browser',
            'window',
            'document',
            'location',
            'localStorage',
            'sessionStorage',
            'indexedDB',
            'navigator',
            'Notification',
          ],
          checkGlobalObject: true,
        },
      ],
      // Replaces the shared list, so it repeats the error-code rule.
      'no-restricted-syntax': [
        'error',
        ...literalErrorCode,
        ...[
          "[object.name='process']",
          "[object.type='MetaProperty']",
          "[object.type='MemberExpression'][object.object.name='globalThis'][object.property.name='process']",
          "[object.type='MemberExpression'][object.object.name='globalThis'][object.property.value='process']",
        ].map((objectSelector) => ({
          selector: `MemberExpression${objectSelector}:matches([computed=false][property.name='env'], [computed=true][property.value='env'])`,
          message: 'Normalize environment at the application boundary.',
        })),
      ],
    },
  },
  {
    files: ['app/{extension,pwa,console}/**/*.{ts,tsx}'],
    languageOptions: { globals: { document: 'readonly', window: 'readonly' } },
  },
  { files: ['**/*.cjs'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
);
