import js from '@eslint/js';

export default [
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        // Browser globals
        window: 'readonly',
        document: 'readonly',
        requestAnimationFrame: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        console: 'readonly',
        AudioContext: 'readonly',
        webkitAudioContext: 'readonly',
        cancelAnimationFrame: 'readonly',
        navigator: 'readonly',
        performance: 'readonly',
        localStorage: 'readonly',
      },
    },
    rules: {
      // --- Errors ---
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-undef': 'error',
      'no-constant-condition': 'error',
      'no-dupe-keys': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'error',
      'no-unsafe-negation': 'error',
      'use-isnan': 'error',
      'valid-typeof': 'error',

      // --- Best practices ---
      'eqeqeq': ['error', 'always'],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-wrappers': 'error',
      'no-throw-literal': 'error',
      'no-var': 'error',
      'prefer-const': ['warn', { destructuring: 'all' }],
      'no-magic-numbers': ['warn', {
        ignore: [-1, 0, 0.5, 1, 2],
        ignoreArrayIndexes: true,
        enforceConst: true,
        ignoreDefaultValues: true,
      }],

      // --- Style ---
      'camelcase': ['warn', { properties: 'never' }],
      'new-cap': ['error', { newIsCap: true, capIsNew: false }],
      'no-array-constructor': 'error',
      'no-multi-assign': 'warn',
      'no-nested-ternary': 'warn',
      'prefer-template': 'warn',
      'semi': ['error', 'always'],
      'quotes': ['warn', 'single', { avoidEscape: true }],

      // --- ES Modules ---
      'no-duplicate-imports': 'error',
    },
  },
  {
    // Ignore build output and config files
    ignores: ['dist/**', 'node_modules/**'],
  },
];
