import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'archive/'] },
  js.configs.recommended,
  { languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.node } },
  {
    // Plain page scripts: they share one scope, and index.html calls their functions.
    files: ['miniapp/**/*.js'],
    languageOptions: { sourceType: 'script', globals: globals.browser },
    rules: { 'no-unused-vars': ['error', { vars: 'local', caughtErrors: 'none' }] }
  },
  {
    files: ['miniapp/app.js'],
    languageOptions: {
      globals: { CONFIG: 'readonly', INSTALL_PACKAGE: 'readonly', COVERAGE: 'readonly', HOME_SIZES: 'readonly', sizeGenerator: 'readonly' }
    }
  },
  { files: ['tests/layout/**/*.js'], languageOptions: {
    globals: {
      ...globals.browser, navigateTo: 'readonly', calculateGenerator: 'readonly', submitServiceRequest: 'readonly'
    }
  } }
];
