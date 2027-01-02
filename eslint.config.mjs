import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import js from '@eslint/js';
import tseslintPlugin from '@typescript-eslint/eslint-plugin';
import tseslintParser from '@typescript-eslint/parser';
import globals from 'globals';
import eslintConfigPrettier from 'eslint-config-prettier/flat';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPluginPath = path.join(__dirname, 'dist', 'index.mjs');

if (!fs.existsSync(distPluginPath)) {
  throw new Error(
    'dist/index.mjs not found. Run "npm run build" before running "npm run lint".'
  );
}

const { default: aiGuardrails } = await import(
  pathToFileURL(distPluginPath).href
);

export default [
  {
    ignores: ['dist/**', 'coverage/**', 'node_modules/**', '.stress-tests/**']
  },
  js.configs.recommended,
  ...tseslintPlugin.configs['flat/recommended'],
  {
    files: ['**/*.{ts,js,mjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.es2022,
        ...globals.node,
        ...globals.jest
      }
    }
  },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tseslintParser
    }
  },
  {
    files: ['**/*.js'],
    languageOptions: {
      sourceType: 'commonjs'
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off'
    }
  },
  {
    ...aiGuardrails.flatConfigs.recommended,
    files: ['src/**/*.ts']
  },
  eslintConfigPrettier
];
